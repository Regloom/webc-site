import {
  buildInvoiceFilename,
  currencySymbol,
  formatInvoiceDate,
  formatMoney,
  formatMoneyNumber,
  formatQuantity,
  validateLogoDataUrl
} from '../calculations.js';

/**
 * Escape HTML special characters to prevent XSS in rendered invoice documents.
 * @param {unknown} value
 * @returns {string}
 */
export function esc(value) {
  return String(value ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

/**
 * Escape text and convert newlines into `<br>`.
 * @param {unknown} value
 * @returns {string}
 */
export function escLines(value) {
  return esc(value).replace(/\r?\n/g, '<br>');
}

/**
 * @param {Record<string, any>} snapshot
 */
function renderPartyRows(party) {
  if (!party) return '';
  const rows = [];
  if (party.name) rows.push({ label: 'Name', html: `<strong>${esc(party.name)}</strong>` });
  if (party.address) rows.push({ label: 'Address', html: escLines(party.address) });
  if (party.phone) rows.push({ label: 'Phone', html: esc(party.phone) });
  if (party.email) rows.push({ label: 'Email', html: esc(party.email) });
  if (party.taxNo) rows.push({ label: 'Tax No', html: `<span class="mono">${esc(party.taxNo)}</span>` });
  if (party.regNo) rows.push({ label: 'Reg No', html: `<span class="mono">${esc(party.regNo)}</span>` });

  return rows.map((r) => `<dt>${esc(r.label)}</dt><dd>${r.html}</dd>`).join('\n');
}

/**
 * @param {Record<string, any>} snapshot
 */
export function renderClassicModern(snapshot) {
  const currency = snapshot.currency || 'EUR';
  const sym = currencySymbol(currency);
  const filename = buildInvoiceFilename(snapshot.client?.name, snapshot.issueDate, snapshot.number);
  const logoCheck = validateLogoDataUrl(snapshot.seller?.logoDataUrl);
  const logoSrc = logoCheck.ok ? logoCheck.value : null;

  const metaParts = [];
  if (snapshot.number) metaParts.push(`Number: ${esc(snapshot.number)}`);
  if (snapshot.issueDate) metaParts.push(`Date: ${esc(formatInvoiceDate(snapshot.issueDate))}`);
  if (snapshot.dueDate) metaParts.push(`Due: ${esc(formatInvoiceDate(snapshot.dueDate))}`);

  const items = Array.isArray(snapshot.items) ? snapshot.items : [];
  const units = [...new Set(items.map((i) => i.unit || 'Hours'))];
  const qtyColHeader = units.length === 1 ? units[0] : 'Qty';

  const itemRows = items
    .map(
      (item) => `<tr>
        <td class="col-item">${escLines(item.description || '—')}${units.length > 1 && item.unit ? ` <span class="unit-muted">(${esc(item.unit)})</span>` : ''}</td>
        <td class="col-num mono">${esc(formatQuantity(item.quantity))}</td>
        <td class="col-num mono">${esc(formatMoneyNumber(item.rateCents))}</td>
        <td class="col-num mono strong">${esc(formatMoneyNumber(item.amountCents))}</td>
      </tr>`
    )
    .join('\n');

  const hasDiscount = Number(snapshot.discountCents) > 0;
  const hasTax = Number(snapshot.taxCents) > 0;
  const taxPct = ((Number(snapshot.taxRateBps) || 0) / 100).toFixed(2).replace(/\.00$/, '');

  const summaryRows = [
    hasDiscount || hasTax
      ? `<tr class="summary-row">
          <td colspan="3">Subtotal</td>
          <td class="col-num mono">${esc(formatMoney(snapshot.subtotalCents, currency))}</td>
        </tr>`
      : '',
    hasDiscount
      ? `<tr class="summary-row">
          <td colspan="3">Discount</td>
          <td class="col-num mono">-${esc(formatMoney(snapshot.discountCents, currency))}</td>
        </tr>`
      : '',
    hasTax
      ? `<tr class="summary-row">
          <td colspan="3">Tax (${esc(taxPct)}%)</td>
          <td class="col-num mono">${esc(formatMoney(snapshot.taxCents, currency))}</td>
        </tr>`
      : '',
    `<tr class="total-row">
      <td colspan="3"><strong>Total</strong></td>
      <td class="col-num mono strong">${esc(formatMoney(snapshot.totalCents, currency))}</td>
    </tr>`
  ]
    .filter(Boolean)
    .join('\n');

  const paymentFields = Array.isArray(snapshot.payment?.fields)
    ? snapshot.payment.fields.filter((f) => f && (f.label || f.value))
    : [];

  const paymentRows = paymentFields
    .map(
      (f) => `<dt>${esc(f.label)}</dt><dd${f.mono ? ' class="mono"' : ''}>${esc(f.value)}</dd>`
    )
    .join('\n');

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
      --ink: #1f2937;
      --muted: #6b7280;
      --border: #d1d5db;
      --panel-bg: #f3f4f6;
      --surface: #ffffff;
      --canvas: #eceff1;
      --font-sans: Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
      --font-mono: ui-monospace, "SFMono-Regular", Menlo, Monaco, Consolas, "Liberation Mono", monospace;
    }

    *, *::before, *::after { box-sizing: border-box; }

    @page {
      size: A4;
      margin: 12mm;
    }

    html, body {
      margin: 0;
      padding: 0;
      color: var(--ink);
      background: var(--canvas);
      font-family: var(--font-sans);
      font-size: 13px;
      line-height: 1.45;
      -webkit-print-color-adjust: exact;
      print-color-adjust: exact;
    }

    body {
      padding: 20px;
    }

    .sheet {
      width: 210mm;
      max-width: 100%;
      min-height: 273mm;
      margin: 0 auto;
      padding: 28px 32px;
      background: var(--surface);
      border-radius: 6px;
      box-shadow: 0 2px 12px rgba(15, 23, 42, 0.08);
      display: flex;
      flex-direction: column;
      gap: 20px;
    }

    .invoice-header {
      display: flex;
      justify-content: space-between;
      align-items: flex-start;
      gap: 24px;
      padding-bottom: 12px;
      border-bottom: 1px solid var(--border);
    }

    .brand img {
      display: block;
      max-height: 64px;
      max-width: 180px;
      object-fit: contain;
      border-radius: 8px;
    }

    .doc-meta {
      text-align: right;
      margin-left: auto;
    }

    .doc-meta h1 {
      margin: 0 0 4px;
      font-size: 28px;
      font-weight: 700;
      letter-spacing: -0.02em;
      line-height: 1.15;
    }

    .doc-meta .meta-line {
      margin: 0;
      font-size: 13px;
      color: var(--muted);
      font-variant-numeric: tabular-nums;
    }

    .grid-2 {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 16px;
      align-items: stretch;
    }

    .panel {
      border: 1px solid var(--border);
      border-radius: 6px;
      overflow: hidden;
      background: var(--surface);
      break-inside: avoid;
      display: flex;
      flex-direction: column;
    }

    .panel-heading {
      padding: 8px 14px;
      background: var(--panel-bg);
      border-bottom: 1px solid var(--border);
      font-size: 13px;
      font-weight: 700;
      color: var(--ink);
    }

    .panel-body {
      padding: 12px 14px;
      flex: 1;
    }

    .kv {
      margin: 0;
      display: grid;
      grid-template-columns: minmax(64px, max-content) minmax(0, 1fr);
      gap: 5px 12px;
    }

    .kv.payment-kv {
      grid-template-columns: minmax(120px, max-content) minmax(0, 1fr);
    }

    .kv dt {
      margin: 0;
      font-weight: 600;
      color: var(--muted);
      text-align: right;
      white-space: nowrap;
    }

    .kv dd {
      margin: 0;
      word-break: break-word;
    }

    .mono {
      font-family: var(--font-mono);
      font-variant-numeric: tabular-nums;
    }

    .strong {
      font-weight: 700;
    }

    .unit-muted {
      color: var(--muted);
      font-size: 12px;
    }

    table.items {
      width: 100%;
      border-collapse: collapse;
    }

    table.items th,
    table.items td {
      padding: 9px 14px;
      border-top: 1px solid var(--border);
      vertical-align: top;
    }

    table.items thead th {
      border-top: 0;
      background: #fafafa;
      font-weight: 600;
      color: var(--ink);
      text-align: left;
    }

    table.items th.col-num,
    table.items td.col-num {
      text-align: right;
      white-space: nowrap;
      width: 14%;
    }

    table.items tbody tr {
      break-inside: avoid;
    }

    table.items tr.summary-row td {
      color: var(--muted);
      background: #fcfcfd;
    }

    table.items tr.total-row td {
      font-size: 14px;
      background: var(--panel-bg);
    }

    .bottom-grid {
      display: grid;
      grid-template-columns: minmax(0, 0.9fr) minmax(0, 1.1fr);
      gap: 16px;
      align-items: start;
    }

    .notes-text {
      margin: 0;
      color: var(--ink);
      white-space: normal;
    }

    .invoice-footer {
      margin-top: auto;
      padding-top: 12px;
      text-align: center;
      font-size: 12px;
      color: var(--muted);
    }

    @media print {
      html, body {
        background: #ffffff;
        padding: 0;
      }

      .sheet {
        width: 100%;
        min-height: 270mm;
        margin: 0;
        padding: 4mm 2mm;
        border-radius: 0;
        box-shadow: none;
      }
    }
  </style>
</head>
<body>
  <article class="sheet">
    <header class="invoice-header">
      <div class="brand">
        ${logoSrc ? `<img src="${esc(logoSrc)}" alt="${esc(snapshot.seller?.name || 'Logo')}">` : ''}
      </div>
      <div class="doc-meta">
        <h1>Invoice</h1>
        <p class="meta-line">${metaParts.join(' &nbsp;|&nbsp; ')}</p>
      </div>
    </header>

    <section class="grid-2" aria-label="Invoice parties">
      <div class="panel">
        <div class="panel-heading">From</div>
        <div class="panel-body">
          <dl class="kv">
            ${renderPartyRows(snapshot.seller)}
          </dl>
        </div>
      </div>

      <div class="panel">
        <div class="panel-heading">For</div>
        <div class="panel-body">
          <dl class="kv">
            ${renderPartyRows(snapshot.client)}
          </dl>
        </div>
      </div>
    </section>

    <section class="panel" aria-label="Services and products">
      <div class="panel-heading">Services / Products</div>
      <table class="items">
        <thead>
          <tr>
            <th>Item</th>
            <th class="col-num">${esc(qtyColHeader)}</th>
            <th class="col-num">Rate (${esc(sym.trim())})</th>
            <th class="col-num">Amount (${esc(sym.trim())})</th>
          </tr>
        </thead>
        <tbody>
          ${itemRows}
          ${summaryRows}
        </tbody>
      </table>
    </section>

    <section class="bottom-grid" aria-label="Notes and payment details">
      <div>
        ${
          notesText
            ? `<div class="panel">
                <div class="panel-heading">Notes</div>
                <div class="panel-body"><p class="notes-text">${escLines(notesText)}</p></div>
              </div>`
            : ''
        }
      </div>

      ${
        paymentRows
          ? `<div class="panel">
              <div class="panel-heading">Payment Method</div>
              <div class="panel-body">
                <dl class="kv payment-kv">
                  ${paymentRows}
                </dl>
              </div>
            </div>`
          : ''
      }
    </section>

    ${footerText ? `<footer class="invoice-footer">${escLines(footerText)}</footer>` : ''}
  </article>
</body>
</html>`;
}
