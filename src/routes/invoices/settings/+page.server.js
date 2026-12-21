import { fail } from '@sveltejs/kit';
import { toCents } from '#lib/invoices/calculations.js';
import { getSyncDb } from '#lib/server/db/index.js';
import { createInvoiceRepositories, isUnlimitedEmail } from '#lib/server/invoices/repositories.js';

const reposFor = (user) =>
  createInvoiceRepositories(getSyncDb(), { unlimited: isUnlimitedEmail(user?.email) });

export const load = async ({ locals }) => {
  const repos = createInvoiceRepositories(getSyncDb());
  const userId = locals.user.id;

  const [sellerProfiles, bankAccounts, clients] = await Promise.all([
    repos.listSellerProfiles(userId),
    repos.listBankAccounts(userId),
    repos.listClients(userId)
  ]);

  return { sellerProfiles, bankAccounts, clients };
};

export const actions = {
  saveSeller: async ({ locals, request }) => {
    const form = await request.formData();
    const repos = reposFor(locals.user);
    const logoAction = String(form.get('logoAction') ?? 'keep');
    const logoDataUrl = String(form.get('logoDataUrl') ?? '');

    try {
      await repos.upsertSellerProfile(locals.user.id, {
        id: String(form.get('id') ?? '') || undefined,
        label: String(form.get('label') ?? ''),
        legalName: String(form.get('legalName') ?? ''),
        address: String(form.get('address') ?? ''),
        phone: String(form.get('phone') ?? ''),
        email: String(form.get('email') ?? ''),
        taxNo: String(form.get('taxNo') ?? ''),
        regNo: String(form.get('regNo') ?? ''),
        keepLogo: logoAction === 'keep',
        logoDataUrl: logoAction === 'clear' ? null : logoDataUrl || null,
        isDefault: form.get('isDefault') === '1'
      });
      return { ok: true, message: 'sellerSaved' };
    } catch (err) {
      return fail(400, { error: err instanceof Error ? err.message : 'Failed to save organization.' });
    }
  },

  deleteSeller: async ({ locals, request }) => {
    const form = await request.formData();
    const id = String(form.get('id') ?? '');
    if (!id) return fail(400, { error: 'Missing id' });
    const repos = createInvoiceRepositories(getSyncDb());
    await repos.deleteSellerProfile(locals.user.id, id);
    return { ok: true };
  },

  saveBank: async ({ locals, request }) => {
    const form = await request.formData();
    const repos = reposFor(locals.user);
    let fields = [];
    try {
      fields = JSON.parse(String(form.get('fieldsJson') ?? '[]'));
    } catch {
      return fail(400, { error: 'Invalid bank fields.' });
    }

    try {
      await repos.upsertBankAccount(locals.user.id, {
        id: String(form.get('id') ?? '') || undefined,
        sellerProfileId: String(form.get('sellerProfileId') ?? ''),
        label: String(form.get('label') ?? ''),
        currency: String(form.get('currency') ?? 'EUR'),
        fields,
        isDefault: form.get('isDefault') === '1'
      });
      return { ok: true, message: 'bankSaved' };
    } catch (err) {
      return fail(400, { error: err instanceof Error ? err.message : 'Failed to save bank account.' });
    }
  },

  deleteBank: async ({ locals, request }) => {
    const form = await request.formData();
    const id = String(form.get('id') ?? '');
    if (!id) return fail(400, { error: 'Missing id' });
    const repos = createInvoiceRepositories(getSyncDb());
    await repos.deleteBankAccount(locals.user.id, id);
    return { ok: true };
  },

  saveClient: async ({ locals, request }) => {
    const form = await request.formData();
    const repos = reposFor(locals.user);

    try {
      await repos.upsertClient(locals.user.id, {
        id: String(form.get('id') ?? '') || undefined,
        name: String(form.get('name') ?? ''),
        address: String(form.get('address') ?? ''),
        phone: String(form.get('phone') ?? ''),
        email: String(form.get('email') ?? ''),
        taxNo: String(form.get('taxNo') ?? ''),
        defaultCurrency: String(form.get('defaultCurrency') ?? 'EUR'),
        defaultRateCents: toCents(String(form.get('defaultRate') ?? '0')),
        defaultUnit: String(form.get('defaultUnit') ?? 'Hours'),
        defaultDescription: String(form.get('defaultDescription') ?? ''),
        defaultSellerProfileId: String(form.get('defaultSellerProfileId') ?? '') || null,
        defaultBankAccountId: String(form.get('defaultBankAccountId') ?? '') || null,
        defaultTemplateId: String(form.get('defaultTemplateId') ?? 'classic-modern'),
        notes: String(form.get('notes') ?? '')
      });
      return { ok: true, message: 'clientSaved' };
    } catch (err) {
      return fail(400, { error: err instanceof Error ? err.message : 'Failed to save client.' });
    }
  },

  deleteClient: async ({ locals, request }) => {
    const form = await request.formData();
    const id = String(form.get('id') ?? '');
    if (!id) return fail(400, { error: 'Missing id' });
    const repos = createInvoiceRepositories(getSyncDb());
    await repos.deleteClient(locals.user.id, id);
    return { ok: true };
  }
};
