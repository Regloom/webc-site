import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildInvoiceFilename,
  computeInvoiceTotals,
  formatInvoiceDate,
  formatMoney,
  suggestNextNumber,
  toCents,
  validateLogoDataUrl
} from '../src/lib/invoices/calculations.js';

test('toCents handles numbers, comma decimals, and invalid inputs', () => {
  assert.equal(toCents(50), 5000);
  assert.equal(toCents('50.25'), 5025);
  assert.equal(toCents('19,99'), 1999);
  assert.equal(toCents(''), 0);
  assert.equal(toCents('abc'), 0);
});

test('computeInvoiceTotals calculates multi-line totals, discount, and tax in integer cents', () => {
  const res = computeInvoiceTotals(
    [
      { description: 'SAP BTP Dev', quantity: 60, unit: 'Hours', rateCents: 5000 },
      { description: 'Consulting', quantity: 2.5, unit: 'Hours', rateCents: 10000 }
    ],
    { discountCents: 25000, taxRateBps: 1900 }
  );

  assert.equal(res.subtotalCents, 325000);
  assert.equal(res.discountCents, 25000);
  assert.equal(res.taxCents, 57000);
  assert.equal(res.totalCents, 357000);
});

test('suggestNextNumber increments YYYY-0MM-N within month and rolls over cleanly', () => {
  const existing = ['2026-011-1', '2026-012-1', '2026-012-2'];
  assert.equal(suggestNextNumber(existing, '2026-12-21'), '2026-012-3');
  assert.equal(suggestNextNumber(existing, '2027-01-05'), '2027-001-1');
});

test('formatInvoiceDate and buildInvoiceFilename produce expected formats', () => {
  assert.equal(formatInvoiceDate('2026-12-21'), '21/12/2026');
  assert.equal(
    buildInvoiceFilename('FrischluftManager GmbH', '2026-12-21', '2026-012-1'),
    'invoice_frischluftmanager_1226'
  );
  assert.equal(formatMoney(300000, 'EUR'), '€3,000.00');
});

test('validateLogoDataUrl accepts PNG/JPEG/WebP and rejects SVG or oversized payloads', () => {
  const validPng = 'data:image/png;base64,iVBORw0KGgo=';
  assert.deepEqual(validateLogoDataUrl(validPng), { ok: true, value: validPng });

  const svgXss = 'data:image/svg+xml;base64,PHN2ZyBvbmxvYWQ9YWxlcnQoMSk+PC9zdmc+';
  assert.equal(validateLogoDataUrl(svgXss).ok, false);

  const huge = `data:image/png;base64,${'A'.repeat(220_000)}`;
  assert.equal(validateLogoDataUrl(huge).ok, false);
});
