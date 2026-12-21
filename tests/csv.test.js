import assert from 'node:assert/strict';
import test from 'node:test';
import {
  groupCsvRowsToInvoices,
  invoicesToCsv,
  normalizeCsvDate,
  parseCsv,
  sampleInvoicesCsv
} from '../src/lib/invoices/csv.js';

test('invoicesToCsv and parseCsv round-trip multi-line invoices with commas and quotes', () => {
  const source = [
    {
      number: '2026-012-1',
      issueDate: '2026-12-21',
      dueDate: '2027-01-05',
      status: 'paid',
      currency: 'EUR',
      templateId: 'classic-modern',
      totalCents: 350000,
      snapshot: {
        client: { name: 'penka GmbH Luft – Klimatechnik' },
        seller: { name: 'IE Egor Tokarev' },
        items: [
          { description: 'SAP BTP, "Clean Core" Dev', quantity: 60, unit: 'Hours', rateCents: 5000 },
          { description: 'AI Workshop', quantity: 5, unit: 'Hours', rateCents: 10000 }
        ],
        discountCents: 0,
        taxRateBps: 0,
        totalCents: 350000,
        notes: 'Line 1\nLine 2'
      }
    }
  ];

  const csv = invoicesToCsv(source);
  assert.ok(csv.startsWith('\uFEFF'));

  const parsed = parseCsv(csv);
  assert.equal(parsed.length, 2);

  const { invoices, errors } = groupCsvRowsToInvoices(parsed);
  assert.equal(errors.length, 0);
  assert.equal(invoices.length, 1);
  assert.equal(invoices[0].number, '2026-012-1');
  assert.equal(invoices[0].items.length, 2);
  assert.equal(invoices[0].items[0].description, 'SAP BTP, "Clean Core" Dev');
  assert.equal(invoices[0].items[1].rateCents, 10000);
  assert.equal(invoices[0].notes, 'Line 1\nLine 2');
});

test('parseCsv supports German semicolon delimiter and DD/MM/YYYY dates', () => {
  const csv = [
    'number;issue_date;status;currency;client_name;description;quantity;unit;rate',
    '2025-001-1;27/01/2025;paid;EUR;actoVent GmbH;Cloud Dev;40;Hours;50,00'
  ].join('\n');

  const rows = parseCsv(csv);
  const { invoices, errors } = groupCsvRowsToInvoices(rows);
  assert.equal(errors.length, 0);
  assert.equal(invoices.length, 1);
  assert.equal(invoices[0].issueDate, '2025-01-27');
  assert.equal(invoices[0].items[0].rateCents, 5000);
});

test('normalizeCsvDate and sampleInvoicesCsv work cleanly', () => {
  assert.equal(normalizeCsvDate('21.12.2026'), '2026-12-21');
  assert.equal(normalizeCsvDate('21/12/2026'), '2026-12-21');
  assert.equal(normalizeCsvDate('2026-12-21'), '2026-12-21');

  const sampleRows = parseCsv(sampleInvoicesCsv());
  assert.equal(sampleRows.length, 1);
  assert.equal(sampleRows[0].number, '2026-012-1');
});
