import { renderClassicModern } from './classic-modern.js';
import { renderMinimalClean } from './minimal-clean.js';

export const INVOICE_TEMPLATES = [
  {
    id: 'classic-modern',
    name: 'Classic Modern',
    description: 'Structured panels & table (modernized HTML5/CSS3 A4)',
    render: renderClassicModern
  },
  {
    id: 'minimal-clean',
    name: 'Minimal Clean',
    description: 'Contemporary borderless layout with accent top bar',
    render: renderMinimalClean
  }
];

const byId = new Map(INVOICE_TEMPLATES.map((tpl) => [tpl.id, tpl]));

export const DEFAULT_TEMPLATE_ID = 'classic-modern';

/**
 * Render an invoice snapshot into a self-contained HTML5/CSS3 A4 document.
 * @param {Record<string, any>} snapshot
 * @param {string} [templateId]
 * @returns {string}
 */
export function renderInvoiceHtml(snapshot, templateId = DEFAULT_TEMPLATE_ID) {
  const tpl = byId.get(templateId) ?? byId.get(DEFAULT_TEMPLATE_ID);
  return tpl.render(snapshot);
}
