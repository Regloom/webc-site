import assert from 'node:assert/strict';
import test from 'node:test';
import { initDb } from '../src/lib/server/db/index.js';
import { user } from '../src/lib/server/db/schema.js';
import { createInvoiceRepositories } from '../src/lib/server/invoices/repositories.js';

async function setupUsersAndRepos() {
  const { db, client } = await initDb('file::memory:', { runMigrations: true });
  const now = new Date();
  await db.insert(user).values([
    { id: 'user-a', name: 'Alice', email: 'alice@example.com', emailVerified: true, createdAt: now, updatedAt: now },
    { id: 'user-b', name: 'Bob', email: 'bob@example.com', emailVerified: true, createdAt: now, updatedAt: now }
  ]);
  return { db, client, repos: createInvoiceRepositories(db) };
}

test('multi-tenant isolation: User B cannot read, mutate, or reference User A data', async () => {
  const { client, repos } = await setupUsersAndRepos();
  try {
    const sellerA = await repos.upsertSellerProfile('user-a', {
      label: 'IE Armenia',
      legalName: 'IE Alice',
      taxNo: '111111'
    });
    const bankA = await repos.upsertBankAccount('user-a', {
      sellerProfileId: sellerA.id,
      label: 'SWIFT EUR',
      currency: 'EUR',
      fields: [{ label: 'BIC', value: 'TESTBICXXX', mono: true }]
    });
    const clientA = await repos.upsertClient('user-a', {
      name: 'Client GmbH',
      defaultSellerProfileId: sellerA.id,
      defaultBankAccountId: bankA.id
    });
    const invA = await repos.createInvoice('user-a', {
      sellerProfileId: sellerA.id,
      clientId: clientA.id,
      bankAccountId: bankA.id,
      number: '2026-012-1',
      issueDate: '2026-12-21',
      status: 'draft',
      currency: 'EUR',
      items: [{ description: 'Work', quantity: 10, unit: 'Hours', rateCents: 5000 }]
    });

    // User B sees empty lists and null lookups
    assert.equal((await repos.listSellerProfiles('user-b')).length, 0);
    assert.equal((await repos.listBankAccounts('user-b')).length, 0);
    assert.equal((await repos.listClients('user-b')).length, 0);
    assert.equal((await repos.listInvoices('user-b')).length, 0);
    assert.equal(await repos.getInvoice('user-b', invA.id), null);

    // User B cannot delete or duplicate User A's invoice
    assert.equal(await repos.deleteInvoice('user-b', invA.id), false);
    await assert.rejects(() => repos.duplicateInvoice('user-b', invA.id), /not found/i);

    // User B cannot link User A's seller/client into User B's invoice
    await assert.rejects(
      () =>
        repos.createInvoice('user-b', {
          sellerProfileId: sellerA.id,
          number: '2026-012-1',
          issueDate: '2026-12-21',
          items: [{ description: 'Hack', quantity: 1, rateCents: 100 }]
        }),
      /not found/i
    );

    // User B CAN use the same invoice number in their own isolated tenant
    const invB = await repos.createInvoice('user-b', {
      number: '2026-012-1',
      issueDate: '2026-12-21',
      currency: 'USD',
      items: [{ description: 'Own work', quantity: 5, rateCents: 10000 }]
    });
    assert.equal(invB.number, '2026-012-1');
    assert.equal(invB.totalCents, 50000);
  } finally {
    client.close();
  }
});

test('issued invoice snapshot stays immutable when client or bank changes, and duplicate increments number', async () => {
  const { client, repos } = await setupUsersAndRepos();
  try {
    const seller = await repos.upsertSellerProfile('user-a', {
      label: 'IE Georgia',
      legalName: 'Alice IE',
      taxNo: '000000000'
    });
    const bank = await repos.upsertBankAccount('user-a', {
      sellerProfileId: seller.id,
      label: 'Wise EUR',
      currency: 'EUR',
      fields: [{ label: 'IBAN', value: 'BE00000000000001', mono: true }]
    });
    const cl = await repos.upsertClient('user-a', {
      name: 'Old Name GmbH',
      email: 'old@example.com'
    });

    const issued = await repos.createInvoice('user-a', {
      sellerProfileId: seller.id,
      clientId: cl.id,
      bankAccountId: bank.id,
      number: '2026-012-1',
      issueDate: '2026-12-21',
      status: 'issued',
      currency: 'EUR',
      items: [{ description: 'Development', quantity: 40, unit: 'Hours', rateCents: 5000 }]
    });

    // Mutate client and bank after issuing
    await repos.upsertClient('user-a', { id: cl.id, name: 'Renamed GmbH', email: 'new@example.com' });
    await repos.upsertBankAccount('user-a', {
      id: bank.id,
      sellerProfileId: seller.id,
      label: 'New Bank',
      currency: 'EUR',
      fields: [{ label: 'IBAN', value: 'DE99999999999999', mono: true }]
    });

    // Issued invoice still holds original snapshot and refuses direct edits
    const reloaded = await repos.getInvoice('user-a', issued.id);
    assert.equal(reloaded.snapshot.client.name, 'Old Name GmbH');
    assert.equal(reloaded.snapshot.payment.fields[0].value, 'BE00000000000001');

    await assert.rejects(
      () =>
        repos.updateInvoice('user-a', issued.id, {
          number: '2026-012-1',
          issueDate: '2026-12-21',
          items: [{ description: 'Tampered', quantity: 1, rateCents: 100 }]
        }),
      /locked/i
    );

    // Duplicating for new month picks up the updated client/bank and increments number
    const dup = await repos.duplicateInvoice('user-a', issued.id, '2026-12-22');
    assert.equal(dup.number, '2026-012-2');
    assert.equal(dup.status, 'draft');
    assert.equal(dup.snapshot.client.name, 'Renamed GmbH');
    assert.equal(dup.snapshot.payment.fields[0].value, 'DE99999999999999');
  } finally {
    client.close();
  }
});

test('per-user quotas enforce limits independently per user while allowing updates', async () => {
  const { db, client } = await setupUsersAndRepos();
  const repos = createInvoiceRepositories(db, {
    maxSellers: 1,
    maxBanks: 1,
    maxClients: 1,
    maxInvoices: 1,
    maxItemsPerInvoice: 2
  });

  try {
    const seller = await repos.upsertSellerProfile('user-a', { label: 'S1', legalName: 'Seller 1' });
    await assert.rejects(
      () => repos.upsertSellerProfile('user-a', { label: 'S2', legalName: 'Seller 2' }),
      /maximum 1 organizations/i
    );
    // Updating existing record still works at the quota ceiling
    await repos.upsertSellerProfile('user-a', { id: seller.id, label: 'S1 Updated', legalName: 'Seller 1' });

    await repos.upsertBankAccount('user-a', { sellerProfileId: seller.id, label: 'B1', fields: [] });
    await assert.rejects(
      () => repos.upsertBankAccount('user-a', { sellerProfileId: seller.id, label: 'B2', fields: [] }),
      /maximum 1 bank accounts/i
    );

    await repos.upsertClient('user-a', { name: 'C1' });
    await assert.rejects(() => repos.upsertClient('user-a', { name: 'C2' }), /maximum 1 clients/i);

    // Too many line items rejected
    await assert.rejects(
      () =>
        repos.createInvoice('user-a', {
          number: '2026-012-1',
          issueDate: '2026-12-21',
          items: [
            { description: 'A', quantity: 1, rateCents: 100 },
            { description: 'B', quantity: 1, rateCents: 100 },
            { description: 'C', quantity: 1, rateCents: 100 }
          ]
        }),
      /maximum 2 line items/i
    );

    await repos.createInvoice('user-a', {
      number: '2026-012-1',
      issueDate: '2026-12-21',
      items: [{ description: 'A', quantity: 1, rateCents: 100 }]
    });
    await assert.rejects(
      () =>
        repos.createInvoice('user-a', {
          number: '2026-012-2',
          issueDate: '2026-12-21',
          items: [{ description: 'B', quantity: 1, rateCents: 100 }]
        }),
      /maximum 1 invoices/i
    );

    // User B still has their own full quota
    const invB = await repos.createInvoice('user-b', {
      number: '2026-012-1',
      issueDate: '2026-12-21',
      items: [{ description: 'Own', quantity: 1, rateCents: 100 }]
    });
    assert.equal(invB.number, '2026-012-1');

    // Unlimited user bypasses all quotas
    const unlimitedRepos = createInvoiceRepositories(db, {
      unlimited: true,
      maxSellers: 1,
      maxInvoices: 1
    });
    await unlimitedRepos.upsertSellerProfile('user-a', { label: 'S2 Unlimited', legalName: 'Seller 2' });
    const invA2 = await unlimitedRepos.createInvoice('user-a', {
      number: '2026-012-2',
      issueDate: '2026-12-21',
      items: [{ description: 'Unlimited', quantity: 1, rateCents: 100 }]
    });
    assert.equal(invA2.number, '2026-012-2');
  } finally {
    client.close();
  }
});
