<script>
  import Seo from '#lib/components/Seo.svelte';
  import InvoiceEditor from '#lib/components/invoices/InvoiceEditor.svelte';
  import { getSettings } from '#lib/settings.svelte.js';

  let { data, form } = $props();

  const settings = getSettings();
  let t = $derived(settings.t);
  let inv = $derived(t.invoices);
</script>

<Seo title={`${inv.actions.newInvoice} · ${t.shell.name}`} noindex />

<div class="page editor-page">
  <InvoiceEditor
    suggestedNumber={data.suggestedNumber}
    sellerProfiles={data.sellerProfiles}
    bankAccounts={data.bankAccounts}
    clients={data.clients}
    error={form?.error ?? ''}
  />
</div>

<style>
  .editor-page {
    max-width: 100rem;
  }
</style>
