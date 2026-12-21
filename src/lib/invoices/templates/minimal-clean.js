import {
  buildInvoiceFilename,
  currencySymbol,
  formatInvoiceDate,
  formatMoney,
  formatMoneyNumber,
  formatQuantity,
  validateLogoDataUrl
} from '../calculations.js';
import { esc, escLines } from './classic-modern.js';

/**
 * Clean minimal borderless HTML5/CSS3 invoice template.
 * @param {Record<string, any>} snapshot
 */
export function renderMinimalClean(snapshot) {
  const currency = snapshot.currency || 'EUR';
  const sym = currencySymbol(currency);
  const filename = buildInvoiceFilename(snapshot.client?.name, snapshot.issueDate, snapshot.number);
  const logoCheck = validateLogoDataUrl(snapshot.seller?.logoDataUrl);
  const logoSrc = logoCheck.ok ? logoCheck.value : null;

  const items = Array.isArray(snapshot.items) ? snapshot.items : [];
  const units = [...new Set(items.map((i) => i.unit || 'Hours'))];
  const qtyColHeader = units.length === 1 ? units[0] : 'Qty';

  const itemRows = items
    .map(
      (item) => `<tr>
        <td>${escLines(item.description || '—')}${units.length > 1 && item.unit ? ` <span class="muted">(${esc(item.unit)})</span>` : ''}</td>
        <td class="num mono">${esc(formatQuantity(item.quantity))}</td>
        <td class="num mono">${esc(formatMoneyNumber(item.rateCents))}</td>
        <td class="num mono strong">${esc(formatMoneyNumber(item.amountCents))}</td>
      </tr>`
    )
    .join('\n');

  const hasDiscount = Number(snapshot.discountCents) > 0;
  const hasTax = Number(snapshot.taxCents) > 0;
  const taxPct = ((Number(snapshot.taxRateBps) || 0) / 100).toFixed(2).replace(/\.00$/, '');

  const paymentFields = Array.isArray(snapshot.payment?.fields)
    ? snapshot.payment.fields.filter((f) => f && (f.label || f.value))
    : [];

  const renderPartyBlock = (label, party) => {
    if (!party) return '';
    const extra = [
      party.phone ? `Tel: ${esc(party.phone)}` : '',
      party.email ? esc(party.email) : '',
      party.taxNo ? `Tax No: <span class="mono">${esc(party.taxNo)}</span>` : '',
      party.regNo ? `Reg No: <span class="mono">${esc(party.regNo)}</span>` : ''
    ].filter(Boolean);

    return `<div class="party">
      <div class="eyebrow">${esc(label)}</div>
      <div class="party-name">${esc(party.name || '')}</div>
      ${party.address ? `<div class="party-address">${escLines(party.address)}</div>` : ''}
      ${extra.length ? `<div class="party-meta">${extra.join('<br>')}</div>` : ''}
    </div>`;
  };

  const notesText = String(snapshot.notes ?? '').trim();
  const footerText = String(snapshot.footerText ?? 'Thank you for choosing our services.').trim();

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${esc(filename)}</title>
  <style>
    :root {
      --accent: #0a6ed1;
      --ink: #0f172a;
      --muted: #64748b;
      --line: #e2e8f0;
      --tint: #f8fafc;
      --font-sans: Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
      --font-mono: ui-monospace, "SFMono-Regular", Menlo, Monaco, Consolas, monospace;
    }

    *, *::before, *::after { box-sizing: border-box; }

    @page {
      size: A4;
      margin: 14mm;
    }

    html, body {
      margin: 0;
      padding: 0;
      background: #e2e8f0;
      color: var(--ink);
      font-family: var(--font-sans);
      font-size: 13px;
      line-height: 1.5;
      -webkit-print-color-adjust: exact;
      print-color-adjust: exact;
    }

    body { padding: 20px; }

    .sheet {
      width: 210mm;
      max-width: 100%;
      min-height: 269mm;
      margin: 0 auto;
      padding: 36px 40px;
      background: #ffffff;
      border-top: 4px solid var(--accent);
      box-shadow: 0 4px 18px rgba(15, 23, 42, 0.08);
      display: flex;
      flex-direction: column;
      gap: 28px;
    }

    .top {
      display: flex;
      justify-content: space-between;
      align-items: flex-start;
      gap: 24px;
    }

    .top img {
      max-height: 52px;
      max-width: 170px;
      object-fit: contain;
      border-radius: 6px;
    }

    .title-block {
      text-align: right;
      margin-left: auto;
    }

    .title-block h1 {
      margin: 0 0 8px;
      font-size: 30px;
      font-weight: 700;
      letter-spacing: -0.03em;
      color: var(--ink);
    }

    .meta-grid {
      display: grid;
      grid-template-columns: auto auto;
      gap: 3px 16px;
      justify-content: end;
      font-size: 12.5px;
    }

    .meta-grid dt { color: var(--muted); }
    .meta-grid dd { margin: 0; font-weight: 600; font-variant-numeric: tabular-nums; }

    .parties {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 32px;
      padding: 18px 0;
      border-top: 1px solid var(--line);
      border-bottom: 1px solid var(--line);
    }

    .eyebrow {
      font-size: 10.5px;
      font-weight: 700;
      text-transform: uppercase;
      letter-spacing: 0.08em;
      color: var(--accent);
      margin-bottom: 6px;
    }

    .party-name {
      font-size: 15px;
      font-weight: 700;
      margin-bottom: 4px;
    }

    .party-address, .party-meta {
      color: var(--muted);
      font-size: 12.5px;
    }

    .party-meta { margin-top: 6px; }

    table.items {
      width: 100%;
      border-collapse: collapse;
    }

    table.items thead th {
      padding: 10px 8px;
      border-bottom: 2px solid var(--ink);
      font-size: 11px;
      text-transform: uppercase;
      letter-spacing: 0.06em;
      color: var(--muted);
      text-align: left;
    }

    table.items tbody td {
      padding: 12px 8px;
      border-bottom: 1px solid var(--line);
      vertical-align: top;
    }

    table.items .num {
      text-align: right;
      white-space: nowrap;
      width: 15%;
    }

    .mono {
      font-family: var(--font-mono);
      font-variant-numeric: tabular-nums;
    }

    .strong { font-weight: 700; }
    .muted { color: var(--muted); }

    .totals {
      margin-left: auto;
      width: min(300px, 100%);
      display: grid;
      grid-template-columns: 1fr auto;
      gap: 6px 20px;
      padding-top: 8px;
    }

    .totals .label { color: var(--muted); }
    .totals .val { text-align: right; }
    .totals .grand {
      padding-top: 10px;
      margin-top: 4px;
      border-top: 2px solid var(--ink);
      font-size: 16px;
      font-weight: 700;
      color: var(--ink);
    }

    .payment-box {
      padding: 16px 20px;
      background: var(--tint);
      border: 1px solid var(--line);
      border-radius: 6px;
      break-inside: avoid;
    }

    .payment-grid {
      margin: 8px 0 0;
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 8px 24px;
    }

    .pay-item {
      display: flex;
      flex-direction: column;
      gap: 1px;
    }

    .pay-label {
      font-size: 11px;
      color: var(--muted);
    }

    .pay-val {
      font-size: 12.5px;
      font-weight: 600;
      word-break: break-word;
    }

    .notes {
      font-size: 12.5px;
      color: var(--muted);
      break-inside: avoid;
    }

    footer {
      margin-top: auto;
      padding-top: 16px;
      border-top: 1px solid var(--line);
      text-align: center;
      font-size: 12px;
      color: var(--muted);
    }

    @media print {
      html, body { background: #ffffff; padding: 0; }
      .sheet {
        width: 100%;
        min-height: 266mm;
        margin: 0;
        padding: 4mm 2mm;
        box-shadow: none;
      }
    }
  </style>
</head>
<body>
  <article class="sheet">
    <header class="top">
      <div>
        ${logoSrc ? `<img src="${esc(logoSrc)}" alt="${esc(snapshot.seller?.name || 'Logo')}">` : ''}
      </div>
      <div class="title-block">
        <h1>INVOICE</h1>
        <dl class="meta-grid">
          ${snapshot.number ? `<dt>Invoice No</dt><dd class="mono">${esc(snapshot.number)}</dd>` : ''}
          ${snapshot.issueDate ? `<dt>Issue Date</dt><dd class="mono">${esc(formatInvoiceDate(snapshot.issueDate))}</dd>` : ''}
          ${snapshot.dueDate ? `<dt>Due Date</dt><dd class="mono">${esc(formatInvoiceDate(snapshot.dueDate))}</dd>` : ''}
        </dl>
      </div>
    </header>

    <section class="parties">
      ${renderPartyBlock('From', snapshot.seller)}
      ${renderPartyBlock('Bill To', snapshot.client)}
    </section>

    <section>
      <table class="items">
        <thead>
          <tr>
            <th>Description</th>
            <th class="num">${esc(qtyColHeader)}</th>
            <th class="num">Rate (${esc(sym.trim())})</th>
            <th class="num">Amount (${esc(sym.trim())})</th>
          </tr>
        </thead>
        <tbody>
          ${itemRows}
        </tbody>
      </table>

      <div class="totals">
        ${
          hasDiscount || hasTax
            ? `<div class="label">Subtotal</div><div class="val mono">${esc(formatMoney(snapshot.subtotalCents, currency))}</div>`
            : ''
        }
        ${
          hasDiscount
            ? `<div class="label">Discount</div><div class="val mono">-${esc(formatMoney(snapshot.discountCents, currency))}</div>`
            : ''
        }
        ${
          hasTax
            ? `<div class="label">Tax (${esc(taxPct)}%)</div><div class="val mono">${esc(formatMoney(snapshot.taxCents, currency))}</div>`
            : ''
        }
        <div class="grand">Total Due</div>
        <div class="grand val mono">${esc(formatMoney(snapshot.totalCents, currency))}</div>
      </div>
    </section>

    ${
      paymentFields.length
        ? `<section class="payment-box">
            <div class="eyebrow">Payment Details</div>
            <div class="payment-grid">
              ${paymentFields
                .map(
                  (f) => `<div class="pay-item">
                    <span class="pay-label">${esc(f.label)}</span>
                    <span class="pay-val${f.mono ? ' mono' : ''}">${esc(f.value)}</span>
                  </div>`
                )
                .join('\n')}
            </div>
          </section>`
        : ''
    }

    ${notesText ? `<section class="notes"><div class="eyebrow">Notes</div><p style="margin:0">${escLines(notesText)}</p></section>` : ''}

    ${footerText ? `<footer>${escLines(footerText)}</footer>` : ''}
  </article>
</body>
</html>`;
}
