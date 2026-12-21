/**
 * Pluggable PDF renderer interface.
 * Phase 1 uses browser-native @page A4 print/save-to-PDF ('browser', 0 MB VPS RAM).
 * Set PDF_PROVIDER=pdfbolt (with PDFBOLT_API_KEY) or PDF_PROVIDER=gotenberg (with GOTENBERG_URL)
 * in the future to enable server-side binary PDF rendering without changing calling routes.
 */
export function getPdfProvider() {
  return process.env.PDF_PROVIDER || 'browser';
}

/**
 * Render self-contained HTML to a PDF Buffer when a server-side provider is configured.
 * @param {string} html
 * @param {{ filename?: string }} [options]
 * @returns {Promise<Buffer>}
 */
export async function renderHtmlToPdfBuffer(html, options = {}) {
  const provider = getPdfProvider();

  if (provider === 'pdfbolt') {
    if (!process.env.PDFBOLT_API_KEY) {
      throw new Error('PDFBOLT_API_KEY is not configured');
    }
    const res = await fetch('https://api.pdfbolt.com/v1/direct', {
      method: 'POST',
      headers: {
        'API-KEY': process.env.PDFBOLT_API_KEY,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        html: Buffer.from(html, 'utf8').toString('base64'),
        printBackground: true,
        preferCSSPageSize: true,
        format: 'A4'
      })
    });
    if (!res.ok) {
      throw new Error(`PDFBolt render failed (${res.status}): ${await res.text()}`);
    }
    return Buffer.from(await res.arrayBuffer());
  }

  if (provider === 'gotenberg') {
    if (!process.env.GOTENBERG_URL) {
      throw new Error('GOTENBERG_URL is not configured');
    }
    const form = new FormData();
    form.append('files', new Blob([html], { type: 'text/html' }), 'index.html');
    form.append('preferCssPageSize', 'true');
    form.append('printBackground', 'true');
    const res = await fetch(`${process.env.GOTENBERG_URL.replace(/\/$/, '')}/forms/chromium/convert/html`, {
      method: 'POST',
      body: form
    });
    if (!res.ok) {
      throw new Error(`Gotenberg render failed (${res.status}): ${await res.text()}`);
    }
    return Buffer.from(await res.arrayBuffer());
  }

  throw new Error(
    `Server-side PDF rendering is disabled (PDF_PROVIDER=${provider}; filename=${options.filename ?? 'invoice'}). Use /invoices/[id]/print.`
  );
}
