<script>
  import { enhance } from '$app/forms';
  import { untrack } from 'svelte';
  import FioriSplitter from '#lib/components/FioriSplitter.svelte';
  import { click } from '#lib/attachments.js';
  import {
    buildInvoiceFilename,
    centsToInput,
    computeInvoiceTotals,
    CURRENCY_CODES,
    formatMoney,
    toCents,
    todayIsoDate
  } from '#lib/invoices/calculations.js';
  import { DEFAULT_TEMPLATE_ID, INVOICE_TEMPLATES, renderInvoiceHtml } from '#lib/invoices/templates/index.js';
  import { getSettings } from '#lib/settings.svelte.js';

  /**
   * Split-screen invoice editor with instant HTML5/CSS3 A4 live preview.
   * @type {{
   *   invoice?: any,
   *   suggestedNumber?: string,
   *   sellerProfiles: any[],
   *   bankAccounts: any[],
   *   clients: any[],
   *   error?: string,
   *   saved?: boolean
   * }}
   */
  let { invoice = null, suggestedNumber = '', sellerProfiles = [], bankAccounts = [], clients = [], error = '', saved = false } = $props();

  const settings = getSettings();
  let t = $derived(settings.t);
  let ed = $derived(t.invoices.editor);

  let isLocked = $derived(invoice?.status === 'issued' || invoice?.status === 'paid');

  // Seed initial form state once from props (untrack avoids Svelte 5 state_referenced_locally warnings)
  const initial = untrack(() => {
    const defaultSeller = sellerProfiles.find((s) => s.isDefault) ?? sellerProfiles[0] ?? null;
    const initialSellerId = invoice?.sellerProfileId ?? defaultSeller?.id ?? '';
    const matchingBanks = bankAccounts.filter((b) => b.sellerProfileId === initialSellerId);
    const defaultBank = matchingBanks.find((b) => b.isDefault) ?? matchingBanks[0] ?? null;
    const snap = invoice?.snapshot ?? null;

    return {
      number: invoice?.number ?? suggestedNumber,
      issueDate: invoice?.issueDate ?? todayIsoDate(),
      dueDate: invoice?.dueDate ?? '',
      currency: invoice?.currency ?? defaultBank?.currency ?? 'EUR',
      templateId: invoice?.templateId ?? DEFAULT_TEMPLATE_ID,
      sellerProfileId: initialSellerId,
      bankAccountId: invoice?.bankAccountId ?? defaultBank?.id ?? '',
      clientId: invoice?.clientId ?? '',
      items:
        snap?.items?.length > 0
          ? snap.items.map((item, idx) => ({
              key: idx + 1,
              description: item.description ?? '',
              quantity: String(item.quantity ?? 1),
              unit: item.unit ?? 'Hours',
              rate: centsToInput(item.rateCents ?? 0),
              autoFilled: false
            }))
          : [{ key: 1, description: '', quantity: '1', unit: 'Hours', rate: '50.00', autoFilled: true }],
      discount: snap?.discountCents ? centsToInput(snap.discountCents) : '',
      taxPercent: snap?.taxRateBps ? String(snap.taxRateBps / 100) : '',
      notes: snap?.notes ?? '',
      footerText: snap?.footerText ?? 'Thank you for choosing our services.'
    };
  });

  let nextItemKey = initial.items.length + 1;

  let number = $state(initial.number);
  let issueDate = $state(initial.issueDate);
  let dueDate = $state(initial.dueDate);
  let currency = $state(initial.currency);
  let templateId = $state(initial.templateId);
  let sellerProfileId = $state(initial.sellerProfileId);
  let bankAccountId = $state(initial.bankAccountId);
  let clientId = $state(initial.clientId);
  let items = $state(initial.items);
  let discount = $state(initial.discount);
  let taxPercent = $state(initial.taxPercent);
  let notes = $state(initial.notes);
  let footerText = $state(initial.footerText);
  let submitting = $state(false);
  /** @type {(HTMLElement & { open: boolean }) | null} */
  let toastEl = $state(null);
  let toastMessage = $state('');

  /** @param {string} msg */
  function showToast(msg) {
    toastMessage = msg;
    if (toastEl) toastEl.open = true;
  }

  let availableBanks = $derived(bankAccounts.filter((b) => b.sellerProfileId === sellerProfileId));

  let selectedSeller = $derived(sellerProfiles.find((s) => s.id === sellerProfileId) ?? null);
  let selectedBank = $derived(bankAccounts.find((b) => b.id === bankAccountId) ?? null);
  let selectedClient = $derived(clients.find((c) => c.id === clientId) ?? null);

  let parsedItems = $derived(
    items.map((row) => ({
      description: row.description,
      quantity: row.quantity,
      unit: row.unit,
      rateCents: toCents(row.rate)
    }))
  );

  let discountCents = $derived(toCents(discount));
  let taxRateBps = $derived(Math.max(0, Math.round((Number(String(taxPercent).replace(',', '.')) || 0) * 100)));

  let totals = $derived(computeInvoiceTotals(parsedItems, { discountCents, taxRateBps }));

  /**
   * Live snapshot for instant A4 preview — falls back to persisted snapshot when locked or reference deleted.
   */
  let liveSnapshot = $derived.by(() => {
    if (isLocked && invoice?.snapshot) return invoice.snapshot;

    const sellerSnap = selectedSeller
      ? {
          name: selectedSeller.legalName,
          address: selectedSeller.address,
          phone: selectedSeller.phone,
          email: selectedSeller.email,
          taxNo: selectedSeller.taxNo,
          regNo: selectedSeller.regNo,
          logoDataUrl: selectedSeller.logoDataUrl ?? null
        }
      : invoice?.snapshot?.seller ?? { name: '', address: '', phone: '', email: '', taxNo: '', regNo: '', logoDataUrl: null };

    const clientSnap = selectedClient
      ? {
          name: selectedClient.name,
          address: selectedClient.address,
          phone: selectedClient.phone,
          email: selectedClient.email,
          taxNo: selectedClient.taxNo
        }
      : invoice?.snapshot?.client ?? { name: '', address: '', phone: '', email: '', taxNo: '' };

    const paymentSnap = selectedBank
      ? {
          label: selectedBank.label,
          currency: selectedBank.currency,
          fields: selectedBank.fields ?? []
        }
      : invoice?.snapshot?.payment ?? { label: '', currency, fields: [] };

    return {
      number,
      issueDate,
      dueDate: dueDate || null,
      currency,
      seller: sellerSnap,
      client: clientSnap,
      payment: paymentSnap,
      items: totals.items,
      subtotalCents: totals.subtotalCents,
      discountCents: totals.discountCents,
      taxRateBps: totals.taxRateBps,
      taxCents: totals.taxCents,
      totalCents: totals.totalCents,
      notes,
      footerText
    };
  });

  let previewHtml = $derived(renderInvoiceHtml(liveSnapshot, templateId));

  let payloadJson = $derived(
    JSON.stringify({
      number,
      issueDate,
      dueDate: dueDate || null,
      currency,
      templateId,
      sellerProfileId: sellerProfileId || null,
      bankAccountId: bankAccountId || null,
      clientId: clientId || null,
      items: parsedItems,
      discountCents,
      taxRateBps,
      notes,
      footerText
    })
  );

  /** When seller profile changes, auto-pick its default bank account */
  function handleSellerChange(newSellerId) {
    sellerProfileId = newSellerId;
    const banks = bankAccounts.filter((b) => b.sellerProfileId === newSellerId);
    const def = banks.find((b) => b.isDefault) ?? banks[0] ?? null;
    bankAccountId = def?.id ?? '';
  }

  /**
   * When picking a client on a new invoice, apply smart client defaults
   * (default seller ИП, bank account, currency, rate, unit, description, template).
   */
  function handleClientChange(newClientId) {
    clientId = newClientId;
    if (invoice) return; // Don't overwrite existing invoice fields when editing
    const cl = clients.find((c) => c.id === newClientId);
    if (!cl) return;

    if (cl.defaultSellerProfileId) {
      sellerProfileId = cl.defaultSellerProfileId;
    }
    if (cl.defaultBankAccountId) {
      bankAccountId = cl.defaultBankAccountId;
    } else if (cl.defaultSellerProfileId) {
      const banks = bankAccounts.filter((b) => b.sellerProfileId === cl.defaultSellerProfileId);
      bankAccountId = (banks.find((b) => b.isDefault) ?? banks[0])?.id ?? '';
    }
    if (cl.defaultCurrency) currency = cl.defaultCurrency;
    if (cl.defaultTemplateId) templateId = cl.defaultTemplateId;

    if (items.length === 1 && (!items[0].description.trim() || items[0].autoFilled)) {
      items = [
        {
          key: nextItemKey++,
          description: cl.defaultDescription || '',
          quantity: items[0].quantity || '1',
          unit: cl.defaultUnit || 'Hours',
          rate: cl.defaultRateCents ? centsToInput(cl.defaultRateCents) : items[0].rate,
          autoFilled: true
        }
      ];
    }
  }

  function applyClientDefaultItem() {
    const cl = selectedClient;
    if (!cl) return;
    const newRow = {
      key: nextItemKey++,
      description: cl.defaultDescription || '',
      quantity: '1',
      unit: cl.defaultUnit || 'Hours',
      rate: cl.defaultRateCents ? centsToInput(cl.defaultRateCents) : '50.00',
      autoFilled: false
    };
    if (items.length === 1 && !items[0].description.trim()) {
      items = [newRow];
    } else {
      items = [...items, newRow];
    }
  }

  function addItem() {
    items = [
      ...items,
      {
        key: nextItemKey++,
        description: '',
        quantity: '1',
        unit: selectedClient?.defaultUnit || 'Hours',
        rate: selectedClient?.defaultRateCents ? centsToInput(selectedClient.defaultRateCents) : '50.00',
        autoFilled: false
      }
    ];
  }

  /** @param {number} key */
  function removeItem(key) {
    if (items.length <= 1) return;
    items = items.filter((item) => item.key !== key);
  }

  function downloadPreviewHtml() {
    const filename = buildInvoiceFilename(liveSnapshot.client?.name, issueDate, number);
    const blob = new Blob([previewHtml], { type: 'text/html;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${filename}.html`;
    a.click();
    URL.revokeObjectURL(url);
  }

  function openPrint() {
    if (!invoice?.id) return;
    window.open(`/invoices/${encodeURIComponent(invoice.id)}/print`, '_blank', 'noopener');
  }

  const enhanceSubmit = () => {
    submitting = true;
    return async ({ update, result }) => {
      await update({ reset: false });
      submitting = false;
      if (result.type === 'success') {
        showToast(ed.savedMessage);
      }
    };
  };
</script>

<ui5-toast bind:this={toastEl} placement="BottomCenter" duration="3000">
  {toastMessage || ed.savedMessage}
</ui5-toast>

<FioriSplitter initialRatio={46} minRatio={30} maxRatio={70} storageKey="invoice-editor-split">
  {#snippet left()}
    <div class="editor-pane">
      {#if error}
        <ui5-message-strip design="Negative" hide-close-button>{error}</ui5-message-strip>
      {/if}
      {#if isLocked}
        <ui5-message-strip design="Information" hide-close-button>{ed.lockedMessage}</ui5-message-strip>
      {/if}

    <ui5-card>
      <ui5-card-header slot="header" title-text={ed.sections.meta}></ui5-card-header>
      <div class="card-grid">
        <div class="field">
          <ui5-label for="inv-number" required show-colon>{ed.number}</ui5-label>
          <ui5-input
            id="inv-number"
            value={number}
            disabled={isLocked}
            oninput={(e) => (number = e.currentTarget.value)}
          ></ui5-input>
        </div>

        <div class="field">
          <ui5-label for="inv-date" required show-colon>{ed.issueDate}</ui5-label>
          <ui5-date-picker
            id="inv-date"
            format-pattern="yyyy-MM-dd"
            value={issueDate}
            disabled={isLocked}
            onui5-change={(e) => (issueDate = e.currentTarget.value)}
          ></ui5-date-picker>
        </div>

        <div class="field">
          <ui5-label for="inv-due" show-colon>{ed.dueDate}</ui5-label>
          <ui5-date-picker
            id="inv-due"
            format-pattern="yyyy-MM-dd"
            value={dueDate}
            disabled={isLocked}
            onui5-change={(e) => (dueDate = e.currentTarget.value)}
          ></ui5-date-picker>
        </div>

        <div class="field">
          <ui5-label for="inv-currency" show-colon>{ed.currency}</ui5-label>
          <ui5-select
            id="inv-currency"
            disabled={isLocked}
            onui5-change={(e) => (currency = e.detail.selectedOption.value)}
          >
            {#each CURRENCY_CODES as code (code)}
              <ui5-option value={code} selected={currency === code}>{code}</ui5-option>
            {/each}
          </ui5-select>
        </div>

        <div class="field full">
          <ui5-label for="inv-template" show-colon>{ed.template}</ui5-label>
          <ui5-select
            id="inv-template"
            disabled={isLocked}
            onui5-change={(e) => (templateId = e.detail.selectedOption.value)}
          >
            {#each INVOICE_TEMPLATES as tpl (tpl.id)}
              <ui5-option value={tpl.id} selected={templateId === tpl.id}>{tpl.name}</ui5-option>
            {/each}
          </ui5-select>
        </div>
      </div>
    </ui5-card>

    <ui5-card>
      <ui5-card-header slot="header" title-text={ed.sections.parties}></ui5-card-header>
      <div class="card-grid">
        <div class="field full">
          <ui5-label for="inv-client" show-colon>{ed.client}</ui5-label>
          <ui5-select
            id="inv-client"
            disabled={isLocked}
            onui5-change={(e) => handleClientChange(e.detail.selectedOption.value)}
          >
            <ui5-option value="" selected={!clientId}>— {ed.selectPlaceholder} —</ui5-option>
            {#each clients as cl (cl.id)}
              <ui5-option value={cl.id} selected={clientId === cl.id}>{cl.name}</ui5-option>
            {/each}
          </ui5-select>
        </div>

        <div class="field">
          <ui5-label for="inv-seller" show-colon>{ed.seller}</ui5-label>
          <ui5-select
            id="inv-seller"
            disabled={isLocked}
            onui5-change={(e) => handleSellerChange(e.detail.selectedOption.value)}
          >
            <ui5-option value="" selected={!sellerProfileId}>— {ed.selectPlaceholder} —</ui5-option>
            {#each sellerProfiles as sp (sp.id)}
              <ui5-option value={sp.id} selected={sellerProfileId === sp.id}>{sp.label}</ui5-option>
            {/each}
          </ui5-select>
        </div>

        <div class="field">
          <ui5-label for="inv-bank" show-colon>{ed.bankAccount}</ui5-label>
          <ui5-select
            id="inv-bank"
            disabled={isLocked}
            onui5-change={(e) => (bankAccountId = e.detail.selectedOption.value)}
          >
            <ui5-option value="" selected={!bankAccountId}>— {ed.selectPlaceholder} —</ui5-option>
            {#each availableBanks as ba (ba.id)}
              <ui5-option value={ba.id} selected={bankAccountId === ba.id}>{ba.label} ({ba.currency})</ui5-option>
            {/each}
          </ui5-select>
        </div>
      </div>
    </ui5-card>

    <ui5-card>
      <ui5-card-header slot="header" title-text={ed.sections.items}>
        {#if !isLocked}
          <div slot="action" class="card-header-actions">
            {#if selectedClient && (selectedClient.defaultDescription || selectedClient.defaultRateCents)}
              <ui5-button design="Transparent" icon="customer" {@attach click(applyClientDefaultItem)}>
                {ed.useClientDefault}
              </ui5-button>
            {/if}
            <ui5-button design="Transparent" icon="add" {@attach click(addItem)}>
              {ed.addItem}
            </ui5-button>
          </div>
        {/if}
      </ui5-card-header>

      <div class="items-body">
        {#each items as item, idx (item.key)}
          <div class="item-row">
            <div class="field item-desc">
              <ui5-label for={`item-desc-${item.key}`}>{ed.itemDescription}</ui5-label>
              <ui5-input
                id={`item-desc-${item.key}`}
                value={item.description}
                disabled={isLocked}
                oninput={(e) => {
                  item.description = e.currentTarget.value;
                  item.autoFilled = false;
                }}
              ></ui5-input>
            </div>

            <div class="item-nums">
              <div class="field">
                <ui5-label for={`item-qty-${item.key}`}>{ed.quantity}</ui5-label>
                <ui5-input
                  id={`item-qty-${item.key}`}
                  type="Number"
                  value={item.quantity}
                  disabled={isLocked}
                  oninput={(e) => (item.quantity = e.currentTarget.value)}
                ></ui5-input>
              </div>

              <div class="field">
                <ui5-label for={`item-unit-${item.key}`}>{ed.unit}</ui5-label>
                <ui5-input
                  id={`item-unit-${item.key}`}
                  value={item.unit}
                  disabled={isLocked}
                  oninput={(e) => (item.unit = e.currentTarget.value)}
                ></ui5-input>
              </div>

              <div class="field">
                <ui5-label for={`item-rate-${item.key}`}>{ed.rate}</ui5-label>
                <ui5-input
                  id={`item-rate-${item.key}`}
                  type="Number"
                  value={item.rate}
                  disabled={isLocked}
                  oninput={(e) => (item.rate = e.currentTarget.value)}
                ></ui5-input>
              </div>

              <div class="field item-amount">
                <span class="mini-label">{ed.amount}</span>
                <strong class="mono">{formatMoney(totals.items[idx]?.amountCents ?? 0, currency)}</strong>
              </div>

              {#if !isLocked && items.length > 1}
                <ui5-button
                  design="Transparent"
                  icon="delete"
                  tooltip={ed.removeItem}
                  accessible-name={ed.removeItem}
                  {@attach click(() => removeItem(item.key))}
                ></ui5-button>
              {/if}
            </div>
          </div>
        {/each}

        <div class="totals-bar">
          <span>{ed.total}</span>
          <strong class="mono total-val">{formatMoney(totals.totalCents, currency)}</strong>
        </div>
      </div>
    </ui5-card>

    <ui5-card>
      <ui5-card-header slot="header" title-text={ed.sections.extras}></ui5-card-header>
      <div class="card-grid">
        <div class="field">
          <ui5-label for="inv-discount" show-colon>{ed.discount}</ui5-label>
          <ui5-input
            id="inv-discount"
            type="Number"
            value={discount}
            placeholder="0.00"
            disabled={isLocked}
            oninput={(e) => (discount = e.currentTarget.value)}
          ></ui5-input>
        </div>

        <div class="field">
          <ui5-label for="inv-tax" show-colon>{ed.taxPercent}</ui5-label>
          <ui5-input
            id="inv-tax"
            type="Number"
            value={taxPercent}
            placeholder="0"
            disabled={isLocked}
            oninput={(e) => (taxPercent = e.currentTarget.value)}
          ></ui5-input>
        </div>

        <div class="field full">
          <ui5-label for="inv-notes" show-colon>{ed.notes}</ui5-label>
          <ui5-textarea
            id="inv-notes"
            rows="2"
            value={notes}
            disabled={isLocked}
            oninput={(e) => (notes = e.currentTarget.value)}
          ></ui5-textarea>
        </div>

        <div class="field full">
          <ui5-label for="inv-footer" show-colon>{ed.footer}</ui5-label>
          <ui5-input
            id="inv-footer"
            value={footerText}
            disabled={isLocked}
            oninput={(e) => (footerText = e.currentTarget.value)}
          ></ui5-input>
        </div>
      </div>
    </ui5-card>

    <div class="action-bar">
      {#if !isLocked}
        <form method="POST" action="?/save" use:enhance={enhanceSubmit} class="inline-form">
          <input type="hidden" name="payload" value={payloadJson} />
          <input type="hidden" name="status" value="draft" />
          <ui5-button type="Submit" design="Default" icon="save" disabled={submitting}>
            {ed.saveDraft}
          </ui5-button>
        </form>

        <form method="POST" action="?/save" use:enhance={enhanceSubmit} class="inline-form">
          <input type="hidden" name="payload" value={payloadJson} />
          <input type="hidden" name="status" value="issued" />
          <ui5-button type="Submit" design="Emphasized" icon="accept" disabled={submitting}>
            {ed.issueInvoice}
          </ui5-button>
        </form>
      {:else}
        <form method="POST" action="?/reopen" use:enhance={enhanceSubmit} class="inline-form">
          <ui5-button type="Submit" design="Default" icon="edit" disabled={submitting}>
            {ed.reopenDraft}
          </ui5-button>
        </form>

        {#if invoice?.status === 'issued'}
          <form method="POST" action="?/markPaid" use:enhance={enhanceSubmit} class="inline-form">
            <ui5-button type="Submit" design="Positive" icon="accept" disabled={submitting}>
              {ed.markPaid}
            </ui5-button>
          </form>
        {/if}
      {/if}

      {#if invoice?.id}
        <form method="POST" action="?/duplicate" use:enhance class="inline-form">
          <ui5-button type="Submit" design="Transparent" icon="copy">
            {ed.duplicate}
          </ui5-button>
        </form>

        <ui5-button design="Emphasized" icon="print" {@attach click(openPrint)}>
          {ed.printPdf}
        </ui5-button>
      {/if}

      <ui5-button design="Transparent" icon="download" {@attach click(downloadPreviewHtml)}>
        {ed.downloadHtml}
      </ui5-button>
    </div>
  </div>
  {/snippet}

  {#snippet right()}
    <aside class="preview-pane" aria-label={ed.previewTitle}>
      <div class="preview-header">
        <span>{ed.previewTitle}</span>
        <span class="muted">A4 · {INVOICE_TEMPLATES.find((tpl) => tpl.id === templateId)?.name}</span>
      </div>
      <div class="preview-frame-wrap">
        <iframe
          class="preview-frame"
          title={ed.previewTitle}
          srcdoc={previewHtml}
          sandbox="allow-same-origin"
        ></iframe>
      </div>
    </aside>
  {/snippet}
</FioriSplitter>

<style>
  .editor-pane {
    display: flex;
    flex-direction: column;
    gap: 1rem;
  }

  .card-header-actions {
    display: flex;
    align-items: center;
    gap: 0.25rem;
  }

  .card-grid {
    padding: 0 1rem 1rem;
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 0.75rem;
  }

  @media (max-width: 600px) {
    .card-grid {
      grid-template-columns: 1fr;
    }
  }

  .field {
    display: flex;
    flex-direction: column;
    gap: 0.25rem;
    min-width: 0;
  }

  .field.full {
    grid-column: 1 / -1;
  }

  .field ui5-input,
  .field ui5-select,
  .field ui5-date-picker,
  .field ui5-textarea {
    width: 100%;
  }

  .items-body {
    padding: 0 1rem 1rem;
    display: flex;
    flex-direction: column;
    gap: 0.875rem;
  }

  .item-row {
    padding: 0.75rem;
    border: 1px solid var(--sapGroup_TitleBorderColor);
    border-radius: 0.5rem;
    display: flex;
    flex-direction: column;
    gap: 0.625rem;
  }

  .item-nums {
    display: grid;
    grid-template-columns: 5.5rem 6rem 6.5rem 1fr auto;
    gap: 0.5rem;
    align-items: end;
  }

  @media (max-width: 600px) {
    .item-nums {
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }
  }

  .item-amount {
    justify-content: flex-end;
    text-align: right;
    padding-bottom: 0.45rem;
  }

  .mini-label {
    font-size: var(--sapFontSmallSize);
    color: var(--sapContent_LabelColor);
  }

  .totals-bar {
    display: flex;
    justify-content: space-between;
    align-items: center;
    padding-top: 0.75rem;
    border-top: 1px solid var(--sapGroup_TitleBorderColor);
    font-size: var(--sapFontLargeSize);
  }

  .total-val {
    font-size: 1.25rem;
    color: var(--sapTitleColor);
  }

  .action-bar {
    display: flex;
    flex-wrap: wrap;
    gap: 0.5rem;
    padding: 0.25rem 0 1rem;
  }

  .inline-form {
    display: inline-flex;
    margin: 0;
  }

  .preview-pane {
    position: sticky;
    top: 1rem;
    display: flex;
    flex-direction: column;
    gap: 0.5rem;
  }

  .preview-header {
    display: flex;
    justify-content: space-between;
    align-items: center;
    font-size: var(--sapFontSmallSize);
    color: var(--sapTextColor);
    font-family: var(--sapFontBoldFamily);
  }

  .muted {
    font-family: var(--sapFontFamily);
    color: var(--sapContent_LabelColor);
  }

  .preview-frame-wrap {
    width: 100%;
    aspect-ratio: 210 / 297;
    border: 1px solid var(--sapGroup_TitleBorderColor);
    border-radius: 0.5rem;
    overflow: hidden;
    background: #eceff1;
    box-shadow: var(--sapContent_Shadow1);
  }

  .preview-frame {
    width: 100%;
    height: 100%;
    border: 0;
    display: block;
    background: #ffffff;
  }

  .mono {
    font-variant-numeric: tabular-nums;
  }
</style>
