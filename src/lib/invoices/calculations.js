export const CURRENCIES = {
  EUR: { code: 'EUR', symbol: '€', name: 'Euro' },
  USD: { code: 'USD', symbol: '$', name: 'US Dollar' },
  GBP: { code: 'GBP', symbol: '£', name: 'British Pound' },
  CHF: { code: 'CHF', symbol: 'CHF ', name: 'Swiss Franc' },
  AMD: { code: 'AMD', symbol: '֏', name: 'Armenian Dram' },
  GEL: { code: 'GEL', symbol: '₾', name: 'Georgian Lari' },
  RUB: { code: 'RUB', symbol: '₽', name: 'Russian Ruble' }
};

export const CURRENCY_CODES = Object.keys(CURRENCIES);

export const INVOICE_STATUSES = ['draft', 'issued', 'paid', 'cancelled'];

export const BANK_FIELD_PRESETS = {
  sepa: [
    { label: 'Bank Name', value: '', mono: false },
    { label: 'BIC', value: '', mono: true },
    { label: 'IBAN', value: '', mono: true },
    { label: 'Recipient', value: '', mono: false }
  ],
  swift: [
    { label: 'Bank Name', value: '', mono: false },
    { label: 'BIC', value: '', mono: true },
    { label: 'Intermediary Bank', value: '', mono: false },
    { label: 'Intermediary Bank BIC', value: '', mono: true },
    { label: "Intermediary Bank's ACC", value: '', mono: true },
    { label: 'Recipient Account', value: '', mono: true },
    { label: 'Recipient', value: '', mono: false }
  ]
};

const moneyFormatter = new Intl.NumberFormat('en-US', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2
});

const qtyFormatter = new Intl.NumberFormat('en-US', {
  minimumFractionDigits: 0,
  maximumFractionDigits: 4
});

/**
 * @param {string} currency
 * @returns {string}
 */
export function currencySymbol(currency = 'EUR') {
  return CURRENCIES[currency]?.symbol ?? `${currency} `;
}

/**
 * Convert numeric or string major units (e.g. "50.00") to integer cents.
 * @param {number | string | null | undefined} value
 * @returns {number}
 */
export function toCents(value) {
  if (value === null || value === undefined || value === '') return 0;
  const num = typeof value === 'string' ? Number(value.replaceAll(',', '.').trim()) : Number(value);
  if (!Number.isFinite(num)) return 0;
  return Math.round(num * 100);
}

/**
 * Convert integer cents to decimal string suitable for inputs (e.g. "50.00").
 * @param {number} cents
 * @returns {string}
 */
export function centsToInput(cents) {
  return ((Number(cents) || 0) / 100).toFixed(2);
}

/**
 * Format integer cents without currency symbol (e.g. "3,000.00").
 * @param {number} cents
 * @returns {string}
 */
export function formatMoneyNumber(cents) {
  return moneyFormatter.format((Number(cents) || 0) / 100);
}

/**
 * Format integer cents with currency symbol (e.g. "€3,000.00").
 * @param {number} cents
 * @param {string} [currency='EUR']
 * @returns {string}
 */
export function formatMoney(cents, currency = 'EUR') {
  const num = Number(cents) || 0;
  const sign = num < 0 ? '-' : '';
  return `${sign}${currencySymbol(currency)}${moneyFormatter.format(Math.abs(num) / 100)}`;
}

/**
 * @param {number | string} qty
 * @returns {string}
 */
export function formatQuantity(qty) {
  const num = Number(qty);
  return Number.isFinite(num) ? qtyFormatter.format(num) : '0';
}

/**
 * Compute normalized line items and integer-cent totals.
 * @param {Array<{ description?: string, quantity?: number | string, unit?: string, rateCents?: number }>} items
 * @param {{ discountCents?: number, taxRateBps?: number }} [options]
 */
export function computeInvoiceTotals(items = [], { discountCents = 0, taxRateBps = 0 } = {}) {
  const normalizedItems = items.map((item) => {
    const rawQty = typeof item.quantity === 'string' ? Number(item.quantity.replaceAll(',', '.')) : Number(item.quantity);
    const quantity = Number.isFinite(rawQty) && rawQty >= 0 ? rawQty : 0;
    const rateCents = Math.max(0, Math.round(Number(item.rateCents) || 0));
    const amountCents = Math.round(quantity * rateCents);
    return {
      description: String(item.description ?? '').trim(),
      quantity,
      unit: String(item.unit ?? 'Hours').trim() || 'Hours',
      rateCents,
      amountCents
    };
  });

  const subtotalCents = normalizedItems.reduce((sum, item) => sum + item.amountCents, 0);
  const safeDiscountCents = Math.max(0, Math.min(subtotalCents, Math.round(Number(discountCents) || 0)));
  const taxableCents = Math.max(0, subtotalCents - safeDiscountCents);
  const safeTaxRateBps = Math.max(0, Math.min(10000, Math.round(Number(taxRateBps) || 0)));
  const taxCents = Math.round((taxableCents * safeTaxRateBps) / 10000);
  const totalCents = taxableCents + taxCents;

  return {
    items: normalizedItems,
    subtotalCents,
    discountCents: safeDiscountCents,
    taxRateBps: safeTaxRateBps,
    taxCents,
    totalCents
  };
}

/**
 * Format ISO date (YYYY-MM-DD) as DD/MM/YYYY.
 * @param {string | null | undefined} isoDate
 * @returns {string}
 */
export function formatInvoiceDate(isoDate) {
  if (!isoDate) return '';
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(isoDate).trim());
  if (!match) return String(isoDate);
  return `${match[3]}/${match[2]}/${match[1]}`;
}

/**
 * Return today's date in YYYY-MM-DD.
 * @param {Date} [now]
 * @returns {string}
 */
export function todayIsoDate(now = new Date()) {
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/**
 * Suggest the next invoice number following the `YYYY-0MM-N` pattern.
 * @param {string[]} existingNumbers
 * @param {string} [issueDate]
 * @returns {string}
 */
export function suggestNextNumber(existingNumbers = [], issueDate = todayIsoDate()) {
  const match = /^(\d{4})-(\d{2})/.exec(issueDate || '');
  const now = new Date();
  const year = match ? match[1] : String(now.getFullYear());
  const month = match ? match[2] : String(now.getMonth() + 1).padStart(2, '0');
  const prefix = `${year}-0${month}-`;

  let maxSeq = 0;
  for (const raw of existingNumbers) {
    if (typeof raw !== 'string' || !raw.startsWith(prefix)) continue;
    const tail = Number.parseInt(raw.slice(prefix.length), 10);
    if (Number.isFinite(tail) && tail > maxSeq) maxSeq = tail;
  }
  return `${prefix}${maxSeq + 1}`;
}

/**
 * Build a clean filename matching `invoice_<client>_<MMYY>`.
 * @param {string} [clientName]
 * @param {string} [issueDate]
 * @param {string} [number]
 * @returns {string}
 */
export function buildInvoiceFilename(clientName = '', issueDate = '', number = '') {
  const firstWord = String(clientName)
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .split('_')[0];

  const dateMatch = /^(\d{4})-(\d{2})/.exec(issueDate || '');
  const mmyy = dateMatch ? `${dateMatch[2]}${dateMatch[1].slice(2)}` : '';

  if (firstWord && mmyy) return `invoice_${firstWord}_${mmyy}`;
  const fallback = String(number || 'draft').replace(/[^a-zA-Z0-9_-]+/g, '_');
  return `invoice_${fallback}`;
}

const ALLOWED_LOGO_RE = /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/;
export const MAX_LOGO_DATA_URL_LENGTH = 210_000; // ~150 KB binary

/**
 * Validate and sanitize an uploaded raster logo data URL (blocks SVG XSS and oversized uploads).
 * @param {string | null | undefined} value
 * @returns {{ ok: true, value: string | null } | { ok: false, error: string }}
 */
export function validateLogoDataUrl(value) {
  if (!value || !String(value).trim()) return { ok: true, value: null };
  const trimmed = String(value).trim();
  if (trimmed.length > MAX_LOGO_DATA_URL_LENGTH) {
    return { ok: false, error: 'Logo image must be smaller than 150 KB.' };
  }
  if (!ALLOWED_LOGO_RE.test(trimmed)) {
    return { ok: false, error: 'Logo must be a PNG, JPEG, or WebP image.' };
  }
  return { ok: true, value: trimmed };
}
