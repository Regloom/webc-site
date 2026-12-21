import { error, fail, redirect } from '@sveltejs/kit';
import { getSyncDb } from '#lib/server/db/index.js';
import { createInvoiceRepositories, isUnlimitedEmail } from '#lib/server/invoices/repositories.js';

export const load = async ({ locals, params }) => {
  const repos = createInvoiceRepositories(getSyncDb());
  const userId = locals.user.id;

  const [invoice, sellerProfiles, bankAccounts, clients] = await Promise.all([
    repos.getInvoice(userId, params.id),
    repos.listSellerProfiles(userId),
    repos.listBankAccounts(userId),
    repos.listClients(userId)
  ]);

  if (!invoice) error(404, 'Invoice not found');

  return { invoice, sellerProfiles, bankAccounts, clients };
};

export const actions = {
  save: async ({ locals, params, request }) => {
    const form = await request.formData();
    const rawPayload = String(form.get('payload') ?? '');
    const status = String(form.get('status') ?? 'draft');

    let payload;
    try {
      payload = JSON.parse(rawPayload);
    } catch {
      return fail(400, { error: 'Invalid invoice payload.' });
    }

    const repos = createInvoiceRepositories(getSyncDb());
    try {
      await repos.updateInvoice(locals.user.id, params.id, { ...payload, status });
      return { saved: true };
    } catch (err) {
      return fail(400, {
        error: err instanceof Error ? err.message : 'Failed to save invoice.'
      });
    }
  },

  reopen: async ({ locals, params }) => {
    const repos = createInvoiceRepositories(getSyncDb());
    try {
      await repos.updateInvoiceStatus(locals.user.id, params.id, 'draft');
      return { saved: true };
    } catch (err) {
      return fail(400, { error: err instanceof Error ? err.message : 'Failed to reopen invoice.' });
    }
  },

  markPaid: async ({ locals, params }) => {
    const repos = createInvoiceRepositories(getSyncDb());
    try {
      await repos.updateInvoiceStatus(locals.user.id, params.id, 'paid');
      return { saved: true };
    } catch (err) {
      return fail(400, { error: err instanceof Error ? err.message : 'Failed to mark paid.' });
    }
  },

  duplicate: async ({ locals, params }) => {
    const repos = createInvoiceRepositories(getSyncDb(), {
      unlimited: isUnlimitedEmail(locals.user.email)
    });
    let copy;
    try {
      copy = await repos.duplicateInvoice(locals.user.id, params.id);
    } catch (err) {
      return fail(400, { error: err instanceof Error ? err.message : 'Failed to duplicate invoice.' });
    }
    redirect(303, `/invoices/${copy.id}`);
  }
};
