import crypto from 'node:crypto';
import { and, desc, eq } from 'drizzle-orm';
import {
  computeInvoiceTotals,
  INVOICE_STATUSES,
  suggestNextNumber,
  todayIsoDate,
  validateLogoDataUrl
} from '#lib/invoices/calculations.js';
import { DEFAULT_TEMPLATE_ID } from '#lib/invoices/templates/index.js';
import { bankAccounts, clients, invoices, sellerProfiles } from '../db/schema.js';

const newId = () => crypto.randomUUID();
const nowMs = () => Date.now();

/**
 * Safely parse JSON with a fallback value.
 * @template T
 * @param {string | null | undefined} text
 * @param {T} fallback
 * @returns {T}
 */
function parseJson(text, fallback) {
  if (!text) return fallback;
  try {
    return JSON.parse(text);
  } catch {
    return fallback;
  }
}

/**
 * Normalize bank account key-value fields.
 * @param {unknown} raw
 */
export function normalizeBankFields(raw) {
  if (!Array.isArray(raw)) return [];
  return raw
    .map((item) => ({
      label: String(item?.label ?? '').trim(),
      value: String(item?.value ?? '').trim(),
      mono: Boolean(item?.mono)
    }))
    .filter((f) => f.label || f.value);
}

/**
 * Create tenant-isolated invoice domain repositories bound to a Drizzle DB instance.
 * Every read and write strictly enforces `userId` ownership.
 *
 * @param {any} db
 */
export function createInvoiceRepositories(db) {
  // -------------------------------------------------------------------------
  // Seller Profiles (Organizations / ИП)
  // -------------------------------------------------------------------------

  async function listSellerProfiles(userId) {
    return db
      .select()
      .from(sellerProfiles)
      .where(eq(sellerProfiles.userId, userId))
      .orderBy(desc(sellerProfiles.isDefault), sellerProfiles.label);
  }

  async function getSellerProfile(userId, id) {
    if (!id) return null;
    const rows = await db
      .select()
      .from(sellerProfiles)
      .where(and(eq(sellerProfiles.id, id), eq(sellerProfiles.userId, userId)))
      .limit(1);
    return rows[0] ?? null;
  }

  async function upsertSellerProfile(userId, input) {
    const label = String(input.label ?? '').trim();
    const legalName = String(input.legalName ?? '').trim();
    if (!label) throw new Error('Profile label is required.');
    if (!legalName) throw new Error('Legal name is required.');

    const logoCheck = validateLogoDataUrl(input.logoDataUrl);
    if (!logoCheck.ok) throw new Error(logoCheck.error);

    const ts = nowMs();
    const isDefault = Boolean(input.isDefault);

    if (isDefault) {
      await db
        .update(sellerProfiles)
        .set({ isDefault: false, updatedAt: ts })
        .where(eq(sellerProfiles.userId, userId));
    }

    if (input.id) {
      const existing = await getSellerProfile(userId, input.id);
      if (!existing) throw new Error('Seller profile not found.');

      const logoDataUrl = input.keepLogo ? existing.logoDataUrl : logoCheck.value;
      await db
        .update(sellerProfiles)
        .set({
          label,
          legalName,
          address: String(input.address ?? '').trim(),
          phone: String(input.phone ?? '').trim(),
          email: String(input.email ?? '').trim(),
          taxNo: String(input.taxNo ?? '').trim(),
          regNo: String(input.regNo ?? '').trim(),
          logoDataUrl,
          isDefault,
          updatedAt: ts
        })
        .where(and(eq(sellerProfiles.id, input.id), eq(sellerProfiles.userId, userId)));
      return getSellerProfile(userId, input.id);
    }

    const existingList = await listSellerProfiles(userId);
    const id = newId();
    await db.insert(sellerProfiles).values({
      id,
      userId,
      label,
      legalName,
      address: String(input.address ?? '').trim(),
      phone: String(input.phone ?? '').trim(),
      email: String(input.email ?? '').trim(),
      taxNo: String(input.taxNo ?? '').trim(),
      regNo: String(input.regNo ?? '').trim(),
      logoDataUrl: logoCheck.value,
      isDefault: isDefault || existingList.length === 0,
      createdAt: ts,
      updatedAt: ts
    });
    return getSellerProfile(userId, id);
  }

  async function deleteSellerProfile(userId, id) {
    const existing = await getSellerProfile(userId, id);
    if (!existing) return false;
    await db
      .delete(sellerProfiles)
      .where(and(eq(sellerProfiles.id, id), eq(sellerProfiles.userId, userId)));
    return true;
  }

  // -------------------------------------------------------------------------
  // Bank Accounts (linked to Seller Profile)
  // -------------------------------------------------------------------------

  async function listBankAccounts(userId) {
    const rows = await db
      .select()
      .from(bankAccounts)
      .where(eq(bankAccounts.userId, userId))
      .orderBy(desc(bankAccounts.isDefault), bankAccounts.label);
    return rows.map((row) => ({ ...row, fields: parseJson(row.fieldsJson, []) }));
  }

  async function getBankAccount(userId, id) {
    if (!id) return null;
    const rows = await db
      .select()
      .from(bankAccounts)
      .where(and(eq(bankAccounts.id, id), eq(bankAccounts.userId, userId)))
      .limit(1);
    if (!rows[0]) return null;
    return { ...rows[0], fields: parseJson(rows[0].fieldsJson, []) };
  }

  async function upsertBankAccount(userId, input) {
    const label = String(input.label ?? '').trim();
    if (!label) throw new Error('Bank account label is required.');

    const seller = await getSellerProfile(userId, input.sellerProfileId);
    if (!seller) throw new Error('Seller profile not found.');

    const fields = normalizeBankFields(input.fields);
    const currency = String(input.currency ?? 'EUR').trim().toUpperCase() || 'EUR';
    const isDefault = Boolean(input.isDefault);
    const ts = nowMs();

    if (isDefault) {
      await db
        .update(bankAccounts)
        .set({ isDefault: false, updatedAt: ts })
        .where(and(eq(bankAccounts.userId, userId), eq(bankAccounts.sellerProfileId, seller.id)));
    }

    if (input.id) {
      const existing = await getBankAccount(userId, input.id);
      if (!existing) throw new Error('Bank account not found.');

      await db
        .update(bankAccounts)
        .set({
          sellerProfileId: seller.id,
          label,
          currency,
          fieldsJson: JSON.stringify(fields),
          isDefault,
          updatedAt: ts
        })
        .where(and(eq(bankAccounts.id, input.id), eq(bankAccounts.userId, userId)));
      return getBankAccount(userId, input.id);
    }

    const existingForSeller = await db
      .select({ id: bankAccounts.id })
      .from(bankAccounts)
      .where(and(eq(bankAccounts.userId, userId), eq(bankAccounts.sellerProfileId, seller.id)));

    const id = newId();
    await db.insert(bankAccounts).values({
      id,
      userId,
      sellerProfileId: seller.id,
      label,
      currency,
      fieldsJson: JSON.stringify(fields),
      isDefault: isDefault || existingForSeller.length === 0,
      createdAt: ts,
      updatedAt: ts
    });
    return getBankAccount(userId, id);
  }

  async function deleteBankAccount(userId, id) {
    const existing = await getBankAccount(userId, id);
    if (!existing) return false;
    await db
      .delete(bankAccounts)
      .where(and(eq(bankAccounts.id, id), eq(bankAccounts.userId, userId)));
    return true;
  }

  // -------------------------------------------------------------------------
  // Clients
  // -------------------------------------------------------------------------

  async function listClients(userId) {
    return db
      .select()
      .from(clients)
      .where(eq(clients.userId, userId))
      .orderBy(clients.name);
  }

  async function getClient(userId, id) {
    if (!id) return null;
    const rows = await db
      .select()
      .from(clients)
      .where(and(eq(clients.id, id), eq(clients.userId, userId)))
      .limit(1);
    return rows[0] ?? null;
  }

  async function upsertClient(userId, input) {
    const name = String(input.name ?? '').trim();
    if (!name) throw new Error('Client name is required.');

    let defaultSellerProfileId = null;
    if (input.defaultSellerProfileId) {
      const seller = await getSellerProfile(userId, input.defaultSellerProfileId);
      if (!seller) throw new Error('Default seller profile not found.');
      defaultSellerProfileId = seller.id;
    }

    let defaultBankAccountId = null;
    if (input.defaultBankAccountId) {
      const bank = await getBankAccount(userId, input.defaultBankAccountId);
      if (!bank) throw new Error('Default bank account not found.');
      defaultBankAccountId = bank.id;
    }

    const ts = nowMs();
    const record = {
      name,
      address: String(input.address ?? '').trim(),
      phone: String(input.phone ?? '').trim(),
      email: String(input.email ?? '').trim(),
      taxNo: String(input.taxNo ?? '').trim(),
      defaultCurrency: String(input.defaultCurrency ?? 'EUR').trim().toUpperCase() || 'EUR',
      defaultRateCents: Math.max(0, Math.round(Number(input.defaultRateCents) || 0)),
      defaultUnit: String(input.defaultUnit ?? 'Hours').trim() || 'Hours',
      defaultDescription: String(input.defaultDescription ?? '').trim(),
      defaultSellerProfileId,
      defaultBankAccountId,
      defaultTemplateId: String(input.defaultTemplateId ?? DEFAULT_TEMPLATE_ID).trim() || DEFAULT_TEMPLATE_ID,
      notes: String(input.notes ?? '').trim(),
      updatedAt: ts
    };

    if (input.id) {
      const existing = await getClient(userId, input.id);
      if (!existing) throw new Error('Client not found.');

      await db
        .update(clients)
        .set(record)
        .where(and(eq(clients.id, input.id), eq(clients.userId, userId)));
      return getClient(userId, input.id);
    }

    const id = newId();
    await db.insert(clients).values({
      id,
      userId,
      ...record,
      createdAt: ts
    });
    return getClient(userId, id);
  }

  async function deleteClient(userId, id) {
    const existing = await getClient(userId, id);
    if (!existing) return false;
    await db.delete(clients).where(and(eq(clients.id, id), eq(clients.userId, userId)));
    return true;
  }

  // -------------------------------------------------------------------------
  // Invoices (with immutable JSON snapshot on issue)
  // -------------------------------------------------------------------------

  async function listInvoices(userId) {
    const rows = await db
      .select()
      .from(invoices)
      .where(eq(invoices.userId, userId))
      .orderBy(desc(invoices.issueDate), desc(invoices.createdAt));

    return rows.map((row) => ({
      ...row,
      snapshot: parseJson(row.snapshotJson, {})
    }));
  }

  async function getInvoice(userId, id) {
    if (!id) return null;
    const rows = await db
      .select()
      .from(invoices)
      .where(and(eq(invoices.id, id), eq(invoices.userId, userId)))
      .limit(1);
    if (!rows[0]) return null;
    return {
      ...rows[0],
      snapshot: parseJson(rows[0].snapshotJson, {})
    };
  }

  async function suggestNextInvoiceNumber(userId, issueDate = todayIsoDate()) {
    const rows = await db
      .select({ number: invoices.number })
      .from(invoices)
      .where(eq(invoices.userId, userId));
    return suggestNextNumber(
      rows.map((r) => r.number),
      issueDate
    );
  }

  /**
   * Validate references and assemble a canonical invoice snapshot.
   */
  async function buildValidatedInvoiceData(userId, payload) {
    const number = String(payload.number ?? '').trim();
    if (!number) throw new Error('Invoice number is required.');

    const issueDate = String(payload.issueDate ?? '').trim() || todayIsoDate();
    const dueDate = String(payload.dueDate ?? '').trim() || null;
    const status = INVOICE_STATUSES.includes(payload.status) ? payload.status : 'draft';
    const currency = String(payload.currency ?? 'EUR').trim().toUpperCase() || 'EUR';
    const templateId = String(payload.templateId ?? DEFAULT_TEMPLATE_ID).trim() || DEFAULT_TEMPLATE_ID;

    let sellerProfileId = null;
    let sellerSnap = payload.seller ?? null;
    if (payload.sellerProfileId) {
      const seller = await getSellerProfile(userId, payload.sellerProfileId);
      if (!seller) throw new Error('Selected seller profile not found.');
      sellerProfileId = seller.id;
      sellerSnap = {
        name: seller.legalName,
        address: seller.address,
        phone: seller.phone,
        email: seller.email,
        taxNo: seller.taxNo,
        regNo: seller.regNo,
        logoDataUrl: seller.logoDataUrl ?? null
      };
    }

    let clientId = null;
    let clientSnap = payload.client ?? null;
    if (payload.clientId) {
      const client = await getClient(userId, payload.clientId);
      if (!client) throw new Error('Selected client not found.');
      clientId = client.id;
      clientSnap = {
        name: client.name,
        address: client.address,
        phone: client.phone,
        email: client.email,
        taxNo: client.taxNo
      };
    }

    let bankAccountId = null;
    let paymentSnap = payload.payment ?? null;
    if (payload.bankAccountId) {
      const bank = await getBankAccount(userId, payload.bankAccountId);
      if (!bank) throw new Error('Selected bank account not found.');
      bankAccountId = bank.id;
      paymentSnap = {
        label: bank.label,
        currency: bank.currency,
        fields: bank.fields
      };
    }

    const totals = computeInvoiceTotals(payload.items ?? [], {
      discountCents: payload.discountCents ?? 0,
      taxRateBps: payload.taxRateBps ?? 0
    });

    if (totals.items.length === 0) {
      throw new Error('At least one line item is required.');
    }

    const snapshot = {
      number,
      issueDate,
      dueDate,
      currency,
      seller: sellerSnap ?? { name: '', address: '', phone: '', email: '', taxNo: '', regNo: '', logoDataUrl: null },
      client: clientSnap ?? { name: '', address: '', phone: '', email: '', taxNo: '' },
      payment: paymentSnap ?? { label: '', currency, fields: [] },
      items: totals.items,
      subtotalCents: totals.subtotalCents,
      discountCents: totals.discountCents,
      taxRateBps: totals.taxRateBps,
      taxCents: totals.taxCents,
      totalCents: totals.totalCents,
      notes: String(payload.notes ?? '').trim(),
      footerText: String(payload.footerText ?? 'Thank you for choosing our services.').trim()
    };

    return {
      sellerProfileId,
      clientId,
      bankAccountId,
      number,
      issueDate,
      dueDate,
      status,
      currency,
      templateId,
      totalCents: totals.totalCents,
      snapshotJson: JSON.stringify(snapshot)
    };
  }

  async function createInvoice(userId, payload) {
    const data = await buildValidatedInvoiceData(userId, payload);
    const id = newId();
    const ts = nowMs();
    await db.insert(invoices).values({
      id,
      userId,
      ...data,
      createdAt: ts,
      updatedAt: ts
    });
    return getInvoice(userId, id);
  }

  async function updateInvoice(userId, id, payload) {
    const existing = await getInvoice(userId, id);
    if (!existing) throw new Error('Invoice not found.');
    if (existing.status === 'issued' || existing.status === 'paid') {
      throw new Error('Issued or paid invoices are locked. Reopen as draft or duplicate instead.');
    }

    const data = await buildValidatedInvoiceData(userId, payload);
    await db
      .update(invoices)
      .set({
        ...data,
        updatedAt: nowMs()
      })
      .where(and(eq(invoices.id, id), eq(invoices.userId, userId)));
    return getInvoice(userId, id);
  }

  async function updateInvoiceStatus(userId, id, status) {
    if (!INVOICE_STATUSES.includes(status)) throw new Error('Invalid invoice status.');
    const existing = await getInvoice(userId, id);
    if (!existing) throw new Error('Invoice not found.');

    await db
      .update(invoices)
      .set({ status, updatedAt: nowMs() })
      .where(and(eq(invoices.id, id), eq(invoices.userId, userId)));
    return getInvoice(userId, id);
  }

  /**
   * One-click clone of an invoice for a new month: sets today's date,
   * auto-increments invoice number, resets status to 'draft', and refreshes
   * party/bank details if the referenced master records still exist.
   */
  async function duplicateInvoice(userId, id, issueDate = todayIsoDate()) {
    const source = await getInvoice(userId, id);
    if (!source) throw new Error('Invoice not found.');

    const nextNumber = await suggestNextInvoiceNumber(userId, issueDate);
    const snap = source.snapshot;

    return createInvoice(userId, {
      sellerProfileId: source.sellerProfileId,
      clientId: source.clientId,
      bankAccountId: source.bankAccountId,
      seller: snap.seller,
      client: snap.client,
      payment: snap.payment,
      number: nextNumber,
      issueDate,
      dueDate: null,
      status: 'draft',
      currency: source.currency,
      templateId: source.templateId,
      items: snap.items ?? [],
      discountCents: snap.discountCents ?? 0,
      taxRateBps: snap.taxRateBps ?? 0,
      notes: snap.notes ?? '',
      footerText: snap.footerText ?? 'Thank you for choosing our services.'
    });
  }

  async function deleteInvoice(userId, id) {
    const existing = await getInvoice(userId, id);
    if (!existing) return false;
    await db.delete(invoices).where(and(eq(invoices.id, id), eq(invoices.userId, userId)));
    return true;
  }

  return {
    listSellerProfiles,
    getSellerProfile,
    upsertSellerProfile,
    deleteSellerProfile,
    listBankAccounts,
    getBankAccount,
    upsertBankAccount,
    deleteBankAccount,
    listClients,
    getClient,
    upsertClient,
    deleteClient,
    listInvoices,
    getInvoice,
    suggestNextInvoiceNumber,
    createInvoice,
    updateInvoice,
    updateInvoiceStatus,
    duplicateInvoice,
    deleteInvoice
  };
}
