#!/usr/bin/env node
/**
 * Generic, privacy-safe CLI importer for legacy HTML invoices.
 * Parses folders containing `invoice_*.html` (plus optional `logo.png`),
 * creates deduplicated Seller Profiles, Bank Accounts, Clients, and historical
 * Invoices under an existing user account.
 *
 * Usage:
 *   node scripts/import-local-invoices.mjs --email you@example.com --dir /path/to/invoices [--db file:./data/dev.db] [--dry-run]
 */

import fs from 'node:fs';
import path from 'node:path';
import { eq } from 'drizzle-orm';
import { computeInvoiceTotals, toCents, validateLogoDataUrl } from '../src/lib/invoices/calculations.js';
import { invoicesToCsv } from '../src/lib/invoices/csv.js';
import { initDb } from '../src/lib/server/db/index.js';
import { user } from '../src/lib/server/db/schema.js';
import { createInvoiceRepositories } from '../src/lib/server/invoices/repositories.js';

function parseArgs(argv) {
  const args = {
    email: '',
    dir: '',
    db: process.env.DATABASE_URL || 'file:./data/dev.db',
    toCsv: '',
    clientFilter: '',
    dryRun: false
  };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--email') args.email = argv[++i] ?? '';
    else if (a === '--dir') args.dir = argv[++i] ?? '';
    else if (a === '--db') args.db = argv[++i] ?? args.db;
    else if (a === '--to-csv') args.toCsv = argv[++i] ?? '';
    else if (a === '--client') args.clientFilter = argv[++i] ?? '';
    else if (a === '--dry-run') args.dryRun = true;
  }
  return args;
}

function decodeHtml(str) {
  return String(str ?? '')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .replaceAll('&nbsp;', ' ')
    .replaceAll('&amp;', '&')
    .replaceAll('&lt;', '<')
    .replaceAll('&gt;', '>')
    .replaceAll('&quot;', '"')
    .replaceAll('&#39;', "'")
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)
    .join('\n')
    .trim();
}

function extractDlPairs(sectionHtml) {
  const pairs = [];
  const re = /<dt[^>]*>([\s\S]*?)<\/dt>\s*<dd[^>]*>([\s\S]*?)<\/dd>/gi;
  let m;
  while ((m = re.exec(sectionHtml))) {
    const label = decodeHtml(m[1]);
    const value = decodeHtml(m[2]);
    if (label && value) pairs.push({ label, value });
  }
  return pairs;
}

function parseDmyToIso(dmy) {
  const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(String(dmy ?? '').trim());
  if (!m) return null;
  return `${m[3]}-${m[2]}-${m[1]}`;
}

function parseLegacyInvoiceHtml(html) {
  // Strip HTML comments first so commented-out demo blocks are ignored
  const clean = html.replace(/<!--[\s\S]*?-->/g, '');

  const metaMatch = /Number:\s*([^|<]+)\|\s*Date:\s*([^|<]+)(?:\|\s*Due:\s*([^|<]+))?/i.exec(clean);
  if (!metaMatch) return null;

  const number = metaMatch[1].trim();
  const issueDate = parseDmyToIso(metaMatch[2].trim());
  const dueDate = metaMatch[3] ? parseDmyToIso(metaMatch[3].trim()) : null;
  if (!number || !issueDate) return null;

  const panelSection = (title) => {
    const re = new RegExp(
      `<div class="panel-heading">[\\s\\S]*?${title}[\\s\\S]*?<\\/div>\\s*<div class="panel-body">([\\s\\S]*?)<\\/div>\\s*<\\/div>`,
      'i'
    );
    return re.exec(clean)?.[1] ?? '';
  };

  const fromPairs = extractDlPairs(panelSection('From'));
  const forPairs = extractDlPairs(panelSection('For'));
  const payPairs = extractDlPairs(panelSection('Payment Method'));

  const toMap = (pairs) => {
    const map = {};
    for (const { label, value } of pairs) {
      const k = label.toLowerCase();
      if (!(k in map)) map[k] = value;
    }
    return map;
  };

  const fromMap = toMap(fromPairs);
  const forMap = toMap(forPairs);

  // Extract service rows from <tbody>
  const tbody = /<tbody>([\s\S]*?)<\/tbody>/i.exec(clean)?.[1] ?? '';
  const items = [];
  const trRe = /<tr>([\s\S]*?)<\/tr>/gi;
  let tr;
  while ((tr = trRe.exec(tbody))) {
    const cells = [...tr[1].matchAll(/<td[^>]*>([\s\S]*?)<\/td>/gi)].map((c) => decodeHtml(c[1]));
    if (cells.length >= 4 && cells[0].toLowerCase() !== 'total') {
      const qty = Number(cells[1].replace(',', '.')) || 0;
      const rateCents = toCents(cells[2]);
      items.push({
        description: cells[0],
        quantity: qty,
        unit: 'Hours',
        rateCents
      });
    }
  }

  const currency = clean.includes('€') ? 'EUR' : clean.includes('$') ? 'USD' : 'EUR';

  return {
    number,
    issueDate,
    dueDate,
    currency,
    seller: {
      legalName: fromMap.name || 'Seller',
      address: fromMap.address || '',
      phone: fromMap.phone || '',
      email: fromMap.email || '',
      taxNo: fromMap['tax no'] || '',
      regNo: fromMap['reg no'] || ''
    },
    client: {
      name: forMap.name || 'Client',
      address: forMap.address || '',
      phone: forMap.phone || '',
      email: forMap.email || ''
    },
    paymentFields: payPairs.map((p) => ({
      label: p.label,
      value: p.value,
      mono: /bic|iban|acc|account/i.test(p.label)
    })),
    items
  };
}

function collectHtmlFiles(rootDir) {
  const results = [];
  function walk(dir) {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (entry.isFile() && /^invoice_.*\.html$/i.test(entry.name) && entry.name !== 'invoice_nice.html') {
        results.push(full);
      }
    }
  }
  walk(rootDir);
  return results.sort();
}

const args = parseArgs(process.argv.slice(2));
if (!args.dir || (!args.email && !args.toCsv && !args.dryRun)) {
  console.error(
    'Usage:\n' +
      '  Export to CSV: node scripts/import-local-invoices.mjs --dir <invoices-dir> --to-csv <out.csv> [--client <name>]\n' +
      '  Direct DB:     node scripts/import-local-invoices.mjs --email <user@email> --dir <invoices-dir> [--db file:./data/dev.db] [--dry-run]'
  );
  process.exit(1);
}

const rootDir = path.resolve(args.dir);
if (!fs.existsSync(rootDir)) {
  console.error(`Directory not found: ${rootDir}`);
  process.exit(1);
}

// Optional logo.png in root directory
let logoDataUrl = null;
const logoPath = path.join(rootDir, 'logo.png');
if (fs.existsSync(logoPath)) {
  const dataUrl = `data:image/png;base64,${fs.readFileSync(logoPath).toString('base64')}`;
  const check = validateLogoDataUrl(dataUrl);
  if (check.ok) logoDataUrl = check.value;
}

const htmlFiles = collectHtmlFiles(rootDir);
let parsed = [];
for (const file of htmlFiles) {
  const item = parseLegacyInvoiceHtml(fs.readFileSync(file, 'utf8'));
  if (item && item.items.length > 0) parsed.push({ file, ...item });
}

if (args.clientFilter) {
  const q = args.clientFilter.toLowerCase();
  parsed = parsed.filter((p) => p.client.name.toLowerCase().includes(q));
}

// Sort chronologically so newest seller/bank/client become defaults
parsed.sort((a, b) => a.issueDate.localeCompare(b.issueDate));

console.log(`Found ${htmlFiles.length} HTML files, matched ${parsed.length} invoices.`);

if (args.toCsv) {
  const csvRows = parsed.map((inv) => {
    const totals = computeInvoiceTotals(inv.items);
    return {
      number: inv.number,
      issueDate: inv.issueDate,
      dueDate: inv.dueDate,
      status: 'paid',
      currency: inv.currency,
      templateId: 'classic-modern',
      totalCents: totals.totalCents,
      snapshot: {
        seller: { name: inv.seller.legalName },
        client: { name: inv.client.name },
        items: totals.items,
        discountCents: 0,
        taxRateBps: 0,
        totalCents: totals.totalCents,
        notes: ''
      }
    };
  });
  const outPath = path.resolve(args.toCsv);
  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  fs.writeFileSync(outPath, invoicesToCsv(csvRows), 'utf8');
  console.log(`Wrote ${csvRows.length} invoices to ${outPath}`);
  process.exit(0);
}
if (args.dryRun) {
  const sellers = new Set(parsed.map((p) => `${p.seller.legalName} (${p.seller.taxNo})`));
  const clients = new Set(parsed.map((p) => p.client.name));
  console.log('Dry run summary:');
  console.log('  Sellers:', [...sellers]);
  console.log('  Clients:', [...clients]);
  console.log('  Sample invoice:', parsed[parsed.length - 1]?.number, parsed[parsed.length - 1]?.issueDate);
  process.exit(0);
}

const { db, client } = await initDb(args.db, { runMigrations: true });
try {
  const users = await db
    .select()
    .from(user)
    .where(eq(user.email, args.email.trim().toLowerCase()))
    .limit(1);
  if (!users[0]) {
    console.error(`User with email "${args.email}" not found in ${args.db}. Sign up via /login first.`);
    process.exit(1);
  }
  const userId = users[0].id;
  const repos = createInvoiceRepositories(db);

  const existingSellers = await repos.listSellerProfiles(userId);
  const existingBanks = await repos.listBankAccounts(userId);
  const existingClients = await repos.listClients(userId);
  const existingInvoices = await repos.listInvoices(userId);

  const sellerMap = new Map(existingSellers.map((s) => [`${s.legalName}|${s.taxNo}`, s]));
  const bankMap = new Map(existingBanks.map((b) => [`${b.sellerProfileId}|${b.fieldsJson}`, b]));
  const clientMap = new Map(existingClients.map((c) => [c.name.toLowerCase(), c]));
  const invoiceNumbers = new Set(existingInvoices.map((i) => i.number));

  let imported = 0;
  let skipped = 0;

  for (const inv of parsed) {
    const sellerKey = `${inv.seller.legalName}|${inv.seller.taxNo}`;
    let sellerRow = sellerMap.get(sellerKey);
    if (!sellerRow) {
      const countryHint = /armenia/i.test(inv.seller.address)
        ? 'IE Armenia'
        : /georgia/i.test(inv.seller.address)
          ? 'IE Georgia'
          : inv.seller.legalName;
      sellerRow = await repos.upsertSellerProfile(userId, {
        label: countryHint,
        legalName: inv.seller.legalName,
        address: inv.seller.address,
        phone: inv.seller.phone,
        email: inv.seller.email,
        taxNo: inv.seller.taxNo,
        regNo: inv.seller.regNo,
        logoDataUrl,
        isDefault: true
      });
      sellerMap.set(sellerKey, sellerRow);
    }

    const fieldsJson = JSON.stringify(inv.paymentFields);
    const bankKey = `${sellerRow.id}|${fieldsJson}`;
    let bankRow = bankMap.get(bankKey);
    if (!bankRow && inv.paymentFields.length > 0) {
      const bankName = inv.paymentFields.find((f) => /bank name/i.test(f.label))?.value || 'Bank';
      bankRow = await repos.upsertBankAccount(userId, {
        sellerProfileId: sellerRow.id,
        label: `${bankName} (${inv.currency})`,
        currency: inv.currency,
        fields: inv.paymentFields,
        isDefault: true
      });
      bankMap.set(bankKey, bankRow);
    }

    const clientKey = inv.client.name.toLowerCase();
    let clientRow = clientMap.get(clientKey);
    if (!clientRow) {
      clientRow = await repos.upsertClient(userId, {
        name: inv.client.name,
        address: inv.client.address,
        phone: inv.client.phone,
        email: inv.client.email,
        defaultCurrency: inv.currency,
        defaultRateCents: inv.items[0]?.rateCents ?? 0,
        defaultUnit: inv.items[0]?.unit ?? 'Hours',
        defaultDescription: inv.items[0]?.description ?? '',
        defaultSellerProfileId: sellerRow.id,
        defaultBankAccountId: bankRow?.id ?? null
      });
      clientMap.set(clientKey, clientRow);
    }

    if (invoiceNumbers.has(inv.number)) {
      skipped++;
      continue;
    }

    await repos.createInvoice(userId, {
      sellerProfileId: sellerRow.id,
      clientId: clientRow.id,
      bankAccountId: bankRow?.id ?? null,
      number: inv.number,
      issueDate: inv.issueDate,
      dueDate: inv.dueDate,
      status: 'paid',
      currency: inv.currency,
      templateId: 'classic-modern',
      items: inv.items
    });
    invoiceNumbers.add(inv.number);
    imported++;
  }

  console.log(`Import complete: ${imported} invoices imported, ${skipped} skipped (already existed).`);
} finally {
  client.close();
}
