import { error } from '@sveltejs/kit';
import { buildInvoiceFilename } from '#lib/invoices/calculations.js';
import { renderInvoiceHtml } from '#lib/invoices/templates/index.js';
import { getSyncDb } from '#lib/server/db/index.js';
import { createInvoiceRepositories } from '#lib/server/invoices/repositories.js';

/**
 * Standalone HTML5/CSS3 A4 print & download endpoint for a single invoice.
 * - Default: serves pure self-contained HTML with a tiny screen-only Print/Download bar
 *   so browser "Print -> Save as PDF" produces a clean A4 PDF with the exact filename.
 * - `?download=1`: serves raw self-contained `.html` as a file download (no toolbar).
 */
export async function GET({ locals, params, url }) {
  if (!locals.user) error(401, 'Unauthorized');

  const repos = createInvoiceRepositories(getSyncDb());
  const invoice = await repos.getInvoice(locals.user.id, params.id);
  if (!invoice) error(404, 'Invoice not found');

  const rawHtml = renderInvoiceHtml(invoice.snapshot, invoice.templateId);
  const filename = buildInvoiceFilename(
    invoice.snapshot?.client?.name,
    invoice.issueDate,
    invoice.number
  );

  if (url.searchParams.get('download') === '1') {
    return new Response(rawHtml, {
      headers: {
        'Content-Type': 'text/html; charset=utf-8',
        'Content-Disposition': `attachment; filename="${filename}.html"`,
        'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; img-src data:; base-uri 'none'; form-action 'none'",
        'X-Content-Type-Options': 'nosniff',
        'Referrer-Policy': 'no-referrer',
        'X-Robots-Tag': 'noindex'
      }
    });
  }

  const toolbar = `
  <div class="print-toolbar" role="toolbar" aria-label="Print actions">
    <a class="pt-btn" href="/invoices/${encodeURIComponent(invoice.id)}">← Back</a>
    <a class="pt-btn" href="/invoices/${encodeURIComponent(invoice.id)}/print?download=1">Download HTML</a>
    <button class="pt-btn pt-primary" type="button" onclick="window.print()">Print / Save as PDF</button>
  </div>
  <style>
    .print-toolbar {
      position: sticky;
      top: 12px;
      z-index: 10;
      width: fit-content;
      margin: 0 auto 16px;
      padding: 8px 12px;
      display: flex;
      gap: 8px;
      align-items: center;
      background: rgba(15, 23, 42, 0.9);
      backdrop-filter: blur(8px);
      border-radius: 10px;
      box-shadow: 0 4px 16px rgba(0, 0, 0, 0.2);
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
    }
    .pt-btn {
      appearance: none;
      border: 1px solid rgba(255, 255, 255, 0.22);
      background: rgba(255, 255, 255, 0.1);
      color: #fff;
      font-size: 13px;
      font-weight: 500;
      padding: 7px 14px;
      border-radius: 7px;
      text-decoration: none;
      cursor: pointer;
    }
    .pt-btn:hover { background: rgba(255, 255, 255, 0.2); }
    .pt-primary {
      background: #0a6ed1;
      border-color: #0a6ed1;
    }
    .pt-primary:hover { background: #085caf; }
    @media print {
      .print-toolbar { display: none !important; }
    }
  </style>`;

  const printableHtml = rawHtml.replace('<body>', `<body>${toolbar}`);

  return new Response(printableHtml, {
    headers: {
      'Content-Type': 'text/html; charset=utf-8',
      'Content-Security-Policy':
        "default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; img-src data:; base-uri 'none'; form-action 'none'; frame-ancestors 'self'",
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'no-referrer',
      'X-Robots-Tag': 'noindex'
    }
  });
}
