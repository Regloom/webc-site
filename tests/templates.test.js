import assert from 'node:assert/strict';
import test from 'node:test';
import { INVOICE_TEMPLATES, renderInvoiceHtml } from '../src/lib/invoices/templates/index.js';

const sampleSnapshot = {
  number: '2026-012-1',
  issueDate: '2026-12-21',
  dueDate: '2027-01-04',
  currency: 'EUR',
  seller: {
    name: 'IE Example Seller',
    address: 'Street 1\n0001 City, Country',
    phone: '+1 555 0100',
    email: 'seller@example.com',
    taxNo: '12345678',
    regNo: '987.654321',
    logoDataUrl: null
  },
  client: {
    name: 'Acme <script>alert(1)</script> GmbH',
    address: 'Main St 10\n70173 Stuttgart',
    phone: '+49 711 00000',
    email: 'billing@acme.example'
  },
  payment: {
    label: 'SWIFT Account',
    currency: 'EUR',
    fields: [
      { label: 'Bank Name', value: 'Example Bank', mono: false },
      { label: 'BIC', value: 'EXBKDEMMXXX', mono: true },
      { label: 'Intermediary Bank', value: 'Correspondent Bank AG', mono: false }
    ]
  },
  items: [
    {
      description: 'Cloud Engineering & "Consulting"',
      quantity: 60,
      unit: 'Hours',
      rateCents: 5000,
      amountCents: 300000
    }
  ],
  subtotalCents: 300000,
  discountCents: 0,
  taxRateBps: 0,
  taxCents: 0,
  totalCents: 300000,
  notes: 'Reverse charge applies.\nThank you!',
  footerText: 'Thank you for choosing our services.'
};

for (const tpl of INVOICE_TEMPLATES) {
  test(`template "${tpl.id}" renders self-contained HTML5/CSS3 and escapes XSS`, () => {
    const html = renderInvoiceHtml(sampleSnapshot, tpl.id);

    assert.match(html, /^<!DOCTYPE html>/i);
    assert.match(html, /@page\s*\{/);
    assert.match(html, /2026-012-1/);
    assert.match(html, /21\/12\/2026/);
    assert.match(html, /3,000\.00/);
    assert.match(html, /Correspondent Bank AG/);

    // Zero external CDN dependencies
    assert.doesNotMatch(html, /https?:\/\/.*bootstrap/i);
    assert.doesNotMatch(html, /<link\s+rel="stylesheet"/i);

    // Strict XSS escaping
    assert.doesNotMatch(html, /<script>alert\(1\)<\/script>/);
    assert.match(html, /&lt;script&gt;alert\(1\)&lt;\/script&gt;/);
  });
}
