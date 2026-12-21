import { fail, redirect } from '@sveltejs/kit';
import { getSyncDb } from '#lib/server/db/index.js';
import { createInvoiceRepositories, isUnlimitedEmail } from '#lib/server/invoices/repositories.js';

export const load = async ({ locals }) => {
  const repos = createInvoiceRepositories(getSyncDb());
  const userId = locals.user.id;

  const [sellerProfiles, bankAccounts, clients, suggestedNumber] = await Promise.all([
    repos.listSellerProfiles(userId),
    repos.listBankAccounts(userId),
    repos.listClients(userId),
    repos.suggestNextInvoiceNumber(userId)
  ]);

  return { sellerProfiles, bankAccounts, clients, suggestedNumber };
};

export const actions = {
  save: async ({ locals, request }) => {
    const form = await request.formData();
    const rawPayload = String(form.get('payload') ?? '');
    const status = String(form.get('status') ?? 'draft');

    let payload;
    try {
      payload = JSON.parse(rawPayload);
    } catch {
      return fail(400, { error: 'Invalid invoice payload.' });
    }

    const repos = createInvoiceRepositories(getSyncDb(), {
      unlimited: isUnlimitedEmail(locals.user.email)
    });
    let created;
    try {
      created = await repos.createInvoice(locals.user.id, { ...payload, status });
    } catch (err) {
      return fail(400, {
        error: err instanceof Error ? err.message : 'Failed to create invoice.'
      });
    }

    redirect(303, `/invoices/${created.id}`);
  }
};
