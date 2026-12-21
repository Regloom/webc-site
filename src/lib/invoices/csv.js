import {
  centsToInput,
  INVOICE_STATUSES,
  toCents,
  todayIsoDate
} from './calculations.js';
import { DEFAULT_TEMPLATE_ID } from './templates/index.js';

export const CSV_HEADERS = [
  'number',
  'issue_date',
  'due_date',
  'status',
  'currency',
  'template_id',
  'client_name',
  'seller_name',
  'description',
  'quantity',
  'unit',
  'rate',
  'discount',
  'tax_percent',
  'total',
  'notes'
];

/**
 * Escape a single CSV cell per RFC 4180.
 * @param {unknown} value
 * @returns {string}
 */
function csvCell(value) {
  const s = String(value ?? '');
  if (/[",\r\n;]/.test(s)) {
    return `"${s.replaceAll('"', '""')}"`;
  }
  return s;
}

/**
 * Serialize a list of invoices into UTF-8 BOM CSV (Excel-friendly).
 * Multi-line invoices emit one row per line item sharing the same `number`.
 * @param {any[]} invoices
 * @returns {string}
 */
export function invoicesToCsv(invoices) {
  const lines = [CSV_HEADERS.join(',')];

  for (const inv of invoices) {
    const snap = inv.snapshot ?? {};
    const items = Array.isArray(snap.items) && snap.items.length > 0
      ? snap.items
      : [{ description: '', quantity: 1, unit: 'Hours', rateCents: inv.totalCents ?? 0 }];

    const taxPct = snap.taxRateBps ? String(snap.taxRateBps / 100) : '0';
    const discountStr = snap.discountCents ? centsToInput(snap.discountCents) : '0.00';

    items.forEach((item, idx) => {
      const row = [
        inv.number ?? snap.number ?? '',
        inv.issueDate ?? snap.issueDate ?? '',
        inv.dueDate ?? snap.dueDate ?? '',
        inv.status ?? 'paid',
        inv.currency ?? snap.currency ?? 'EUR',
        inv.templateId ?? DEFAULT_TEMPLATE_ID,
        snap.client?.name ?? '',
        snap.seller?.name ?? '',
        item.description ?? '',
        item.quantity ?? 1,
        item.unit ?? 'Hours',
        centsToInput(item.rateCents ?? 0),
        idx === 0 ? discountStr : '0.00',
        idx === 0 ? taxPct : '0',
        idx === 0 ? centsToInput(inv.totalCents ?? snap.totalCents ?? 0) : '',
        idx === 0 ? (snap.notes ?? '') : ''
      ];
      lines.push(row.map(csvCell).join(','));
    });
  }

  return '\uFEFF' + lines.join('\r\n') + '\r\n';
}

/**
 * Sample CSV template for users to download and fill in.
 */
export function sampleInvoicesCsv() {
  return invoicesToCsv([
    {
      number: '2026-012-1',
      issueDate: todayIsoDate(),
      dueDate: '',
      status: 'paid',
      currency: 'EUR',
      templateId: DEFAULT_TEMPLATE_ID,
      totalCents: 300000,
      snapshot: {
        client: { name: 'Example Client GmbH' },
        seller: { name: 'IE Example Seller' },
        items: [
          {
            description: 'Custom SAP BTP Cloud Development and Maintenance',
            quantity: 60,
            unit: 'Hours',
            rateCents: 5000
          }
        ],
        discountCents: 0,
        taxRateBps: 0,
        totalCents: 300000,
        notes: ''
      }
    }
  ]);
}

/**
 * Detect comma vs semicolon delimiter from the first CSV line.
 * @param {string} text
 * @returns {',' | ';'}
 */
function detectDelimiter(text) {
  const firstLine = text.split(/\r?\n/, 1)[0] ?? '';
  let commas = 0;
  let semis = 0;
  let inQuotes = false;
  for (const ch of firstLine) {
    if (ch === '"') inQuotes = !inQuotes;
    else if (!inQuotes && ch === ',') commas++;
    else if (!inQuotes && ch === ';') semis++;
  }
  return semis > commas ? ';' : ',';
}

/**
 * RFC-4180 CSV parser supporting quoted fields, embedded newlines, BOM, and `,` or `;` delimiters.
 * @param {string} rawText
 * @returns {Array<Record<string, string>>}
 */
export function parseCsv(rawText) {
  const text = String(rawText ?? '').replace(/^\uFEFF/, '');
  if (!text.trim()) return [];

  const delimiter = detectDelimiter(text);
  /** @type {string[][]} */
  const rows = [];
  /** @type {string[]} */
  let currentRow = [];
  let field = '';
  let inQuotes = false;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === delimiter) {
      currentRow.push(field);
      field = '';
    } else if (ch === '\r' || ch === '\n') {
      if (ch === '\r' && text[i + 1] === '\n') i++;
      currentRow.push(field);
      field = '';
      if (currentRow.some((c) => c.trim() !== '')) rows.push(currentRow);
      currentRow = [];
    } else {
      field += ch;
    }
  }
  if (field !== '' || currentRow.length > 0) {
    currentRow.push(field);
    if (currentRow.some((c) => c.trim() !== '')) rows.push(currentRow);
  }

  if (rows.length < 2) return [];

  const headers = rows[0].map((h) => h.trim().toLowerCase().replace(/\s+/g, '_'));
  return rows.slice(1).map((cols) => {
    /** @type {Record<string, string>} */
    const obj = {};
    headers.forEach((h, idx) => {
      if (h) obj[h] = (cols[idx] ?? '').trim();
    });
    return obj;
  });
}

/**
 * Normalize YYYY-MM-DD, DD/MM/YYYY, or DD.MM.YYYY date strings to ISO YYYY-MM-DD.
 * @param {string | undefined} raw
 * @returns {string | null}
 */
export function normalizeCsvDate(raw) {
  const s = String(raw ?? '').trim();
  if (!s) return null;
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
  const dmy = /^(\d{2})[/.](\d{2})[/.](\d{4})$/.exec(s);
  if (dmy) return `${dmy[3]}-${dmy[2]}-${dmy[1]}`;
  return null;
}

/**
 * Group parsed CSV rows into structured invoice import payloads (combining rows with the same `number`).
 * @param {Array<Record<string, string>>} rows
 */
export function groupCsvRowsToInvoices(rows) {
  /** @type {Map<string, any>} */
  const byNumber = new Map();
  /** @type {string[]} */
  const errors = [];

  rows.forEach((row, idx) => {
    const lineNo = idx + 2;
    const number = (row.number || row.invoice_number || '').trim();
    if (!number) {
      errors.push(`Row ${lineNo}: missing invoice number.`);
      return;
    }

    const issueDate = normalizeCsvDate(row.issue_date || row.date);
    if (!issueDate) {
      errors.push(`Row ${lineNo} (${number}): invalid or missing issue_date (use YYYY-MM-DD or DD/MM/YYYY).`);
      return;
    }

    const dueDate = normalizeCsvDate(row.due_date) || null;
    const rawStatus = (row.status || 'paid').toLowerCase();
    const status = INVOICE_STATUSES.includes(rawStatus) ? rawStatus : 'paid';
    const currency = (row.currency || 'EUR').toUpperCase();
    const templateId = row.template_id || DEFAULT_TEMPLATE_ID;

    const qty = Number((row.quantity || row.hours || '1').replace(',', '.'));
    const quantity = Number.isFinite(qty) && qty >= 0 ? qty : 1;
    const unit = row.unit || 'Hours';
    const rateCents = row.rate ? toCents(row.rate) : row.total ? Math.round(toCents(row.total) / (quantity || 1)) : 0;
    const description = row.description || row.item || 'Services';

    let inv = byNumber.get(number);
    if (!inv) {
      inv = {
        number,
        issueDate,
        dueDate,
        status,
        currency,
        templateId,
        clientName: row.client_name || row.client || '',
        sellerName: row.seller_name || row.seller || '',
        discountCents: toCents(row.discount || '0'),
        taxRateBps: Math.max(0, Math.round((Number((row.tax_percent || '0').replace(',', '.')) || 0) * 100)),
        notes: row.notes || '',
        items: []
      };
      byNumber.set(number, inv);
    }

    inv.items.push({ description, quantity, unit, rateCents });
  });

  return { invoices: [...byNumber.values()], errors };
}
