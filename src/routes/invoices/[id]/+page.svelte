<script>
  import Seo from '#lib/components/Seo.svelte';
  import InvoiceEditor from '#lib/components/invoices/InvoiceEditor.svelte';
  import { getSettings } from '#lib/settings.svelte.js';

  let { data, form } = $props();

  const settings = getSettings();
  let t = $derived(settings.t);
  let inv = $derived(t.invoices);

  const STATUS_SCHEME = {
    draft: '10',
    issued: '6',
    paid: '8',
    cancelled: '2'
  };
</script>

<Seo title={`${data.invoice.number} · ${inv.title}`} noindex />

<div class="page editor-page">
  <div class="doc-bar">
    <h1>{inv.editor.invoiceLabel} {data.invoice.number}</h1>
    {#if data.invoice.snapshot?.client?.name}
      <span class="doc-client">{data.invoice.snapshot.client.name}</span>
    {/if}
    <ui5-tag design="Set2" color-scheme={STATUS_SCHEME[data.invoice.status] ?? '10'}>
      {inv.status[data.invoice.status] ?? data.invoice.status}
    </ui5-tag>
  </div>

  <InvoiceEditor
    invoice={data.invoice}
    sellerProfiles={data.sellerProfiles}
    bankAccounts={data.bankAccounts}
    clients={data.clients}
    error={form?.error ?? ''}
    saved={Boolean(form?.saved)}
  />
</div>

<style>
  .editor-page {
    max-width: 100rem;
  }

  .doc-bar {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 0.75rem;
    margin-bottom: 1rem;
  }

  .doc-bar h1 {
    margin: 0;
    font-family: var(--sapFontHeaderFamily, var(--sapFontBoldFamily));
    font-size: 1.25rem;
    font-weight: normal;
    color: var(--sapTitleColor);
  }

  .doc-client {
    color: var(--sapContent_LabelColor);
    font-size: var(--sapFontSize);
  }
</style>
