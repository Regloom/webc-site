import { fail, redirect } from '@sveltejs/kit';
import { groupCsvRowsToInvoices, parseCsv } from '#lib/invoices/csv.js';
import { getSyncDb } from '#lib/server/db/index.js';
import { createInvoiceRepositories, isUnlimitedEmail } from '#lib/server/invoices/repositories.js';

const reposFor = (user) =>
  createInvoiceRepositories(getSyncDb(), { unlimited: isUnlimitedEmail(user?.email) });

export const load = async ({ locals }) => {
  const repos = createInvoiceRepositories(getSyncDb());
  const userId = locals.user.id;

  const [invoices, sellerProfiles, bankAccounts, clients] = await Promise.all([
    repos.listInvoices(userId),
    repos.listSellerProfiles(userId),
    repos.listBankAccounts(userId),
    repos.listClients(userId)
  ]);

  return { invoices, sellerProfiles, bankAccounts, clients };
};

export const actions = {
  duplicate: async ({ locals, request }) => {
    const form = await request.formData();
    const id = String(form.get('id') ?? '');
    if (!id) return fail(400, { error: 'Missing invoice id' });

    const repos = reposFor(locals.user);
    let copy;
    try {
      copy = await repos.duplicateInvoice(locals.user.id, id);
    } catch (err) {
      return fail(400, { error: err instanceof Error ? err.message : 'Failed to duplicate invoice' });
    }
    redirect(303, `/invoices/${copy.id}`);
  },

  setStatus: async ({ locals, request }) => {
    const form = await request.formData();
    const id = String(form.get('id') ?? '');
    const status = String(form.get('status') ?? '');
    if (!id || !status) return fail(400, { error: 'Missing id or status' });

    const repos = createInvoiceRepositories(getSyncDb());
    try {
      await repos.updateInvoiceStatus(locals.user.id, id, status);
      return { ok: true };
    } catch (err) {
      return fail(400, { error: err instanceof Error ? err.message : 'Failed to update status' });
    }
  },

  delete: async ({ locals, request }) => {
    const form = await request.formData();
    const id = String(form.get('id') ?? '');
    if (!id) return fail(400, { error: 'Missing invoice id' });

    const repos = createInvoiceRepositories(getSyncDb());
    const deleted = await repos.deleteInvoice(locals.user.id, id);
    if (!deleted) return fail(404, { error: 'Invoice not found' });
    return { ok: true };
  },

  importCsv: async ({ locals, request }) => {
    const form = await request.formData();
    const file = form.get('file');
    if (!(file instanceof File) || file.size === 0) {
      return fail(400, { error: 'Please choose a CSV file.' });
    }
    if (file.size > 2 * 1024 * 1024) {
      return fail(400, { error: 'CSV file must be smaller than 2 MB.' });
    }

    const fallbackClientId = String(form.get('clientId') ?? '') || null;
    const fallbackSellerId = String(form.get('sellerProfileId') ?? '') || null;
    const fallbackBankId = String(form.get('bankAccountId') ?? '') || null;

    const text = await file.text();
    const rows = parseCsv(text);
    if (rows.length === 0) {
      return fail(400, { error: 'CSV file has no data rows.' });
    }

    const unlimited = isUnlimitedEmail(locals.user.email);
    const { invoices: parsedInvoices, errors: parseErrors } = groupCsvRowsToInvoices(rows);
    if (parsedInvoices.length === 0) {
      return fail(400, { error: parseErrors[0] || 'No valid invoices found in CSV.' });
    }
    if (!unlimited && parsedInvoices.length > 500) {
      return fail(400, { error: 'Maximum 500 invoices per CSV import.' });
    }

    const repos = reposFor(locals.user);
    const userId = locals.user.id;
    const [existingInvoices, sellerProfiles, bankAccounts, clients] = await Promise.all([
      repos.listInvoices(userId),
      repos.listSellerProfiles(userId),
      repos.listBankAccounts(userId),
      repos.listClients(userId)
    ]);

    const existingNumbers = new Set(existingInvoices.map((i) => i.number));
    const clientsByName = new Map(clients.map((c) => [c.name.toLowerCase(), c]));
    const sellersByName = new Map();
    for (const sp of sellerProfiles) {
      sellersByName.set(sp.legalName.toLowerCase(), sp);
      sellersByName.set(sp.label.toLowerCase(), sp);
    }

    const defaultSeller = sellerProfiles.find((s) => s.isDefault) ?? sellerProfiles[0] ?? null;

    let imported = 0;
    let skipped = 0;

    for (const item of parsedInvoices) {
      if (existingNumbers.has(item.number)) {
        skipped++;
        continue;
      }

      const matchedClient =
        (fallbackClientId ? clients.find((c) => c.id === fallbackClientId) : null) ??
        (item.clientName ? clientsByName.get(item.clientName.toLowerCase()) : null) ??
        null;

      const matchedSeller =
        (fallbackSellerId ? sellerProfiles.find((s) => s.id === fallbackSellerId) : null) ??
        (item.sellerName
          ? (sellersByName.get(item.sellerName.toLowerCase()) ?? null)
          : (matchedClient?.defaultSellerProfileId
              ? sellerProfiles.find((s) => s.id === matchedClient.defaultSellerProfileId)
              : null) ?? defaultSeller);

      const sellerBanks = matchedSeller
        ? bankAccounts.filter((b) => b.sellerProfileId === matchedSeller.id)
        : [];
      const matchedBank =
        (fallbackBankId ? bankAccounts.find((b) => b.id === fallbackBankId) : null) ??
        (matchedSeller &&
        matchedClient?.defaultBankAccountId &&
        sellerBanks.some((b) => b.id === matchedClient.defaultBankAccountId)
          ? bankAccounts.find((b) => b.id === matchedClient.defaultBankAccountId)
          : null) ??
        sellerBanks.find((b) => b.isDefault) ??
        sellerBanks[0] ??
        null;

      try {
        await repos.createInvoice(userId, {
          sellerProfileId: matchedSeller?.id ?? null,
          clientId: matchedClient?.id ?? null,
          bankAccountId: matchedBank?.id ?? null,
          seller: !matchedSeller && item.sellerName ? { name: item.sellerName } : undefined,
          client: !matchedClient && item.clientName ? { name: item.clientName } : undefined,
          number: item.number,
          issueDate: item.issueDate,
          dueDate: item.dueDate,
          status: item.status,
          currency: item.currency,
          templateId: item.templateId,
          items: item.items,
          discountCents: item.discountCents,
          taxRateBps: item.taxRateBps,
          notes: item.notes
        });
        existingNumbers.add(item.number);
        imported++;
      } catch (err) {
        parseErrors.push(`${item.number}: ${err instanceof Error ? err.message : 'failed'}`);
      }
    }

    return { ok: true, imported, skipped, parseErrors };
  }
};
