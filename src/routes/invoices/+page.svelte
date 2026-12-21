<script>
  import { enhance } from '$app/forms';
  import { goto } from '$app/navigation';
  import { resolve } from '$app/paths';
  import Seo from '#lib/components/Seo.svelte';
  import { click } from '#lib/attachments.js';
  import { formatInvoiceDate, formatMoney } from '#lib/invoices/calculations.js';
  import { getSettings } from '#lib/settings.svelte.js';

  let { data, form } = $props();

  const settings = getSettings();
  let t = $derived(settings.t);
  let inv = $derived(t.invoices);

  let search = $state('');
  let paidFilter = $state('all'); // 'all' | 'unpaid' | 'paid'
  let sellerFilter = $state('all');
  let clientFilter = $state('all');

  /** @type {(HTMLElement & { open: boolean }) | null} */
  let importDialog = $state(null);
  /** @type {(HTMLElement & { open: boolean }) | null} */
  let toastEl = $state(null);
  let toastText = $state('');
  let importClientId = $state('');
  let importSellerId = $state('');
  let importBankId = $state('');
  let importing = $state(false);

  let importBanks = $derived(
    importSellerId
      ? data.bankAccounts.filter((b) => b.sellerProfileId === importSellerId)
      : data.bankAccounts
  );

  let exportHref = $derived.by(() => {
    const params = new URLSearchParams();
    if (clientFilter !== 'all') params.set('clientId', clientFilter);
    if (sellerFilter !== 'all') params.set('sellerId', sellerFilter);
    if (paidFilter !== 'all') params.set('status', paidFilter);
    const qs = params.toString();
    return qs ? `/invoices/export?${qs}` : '/invoices/export';
  });

  function openImportDialog() {
    importClientId = clientFilter !== 'all' ? clientFilter : '';
    importSellerId = sellerFilter !== 'all' ? sellerFilter : '';
    importBankId = '';
    if (importDialog) importDialog.open = true;
  }

  /** @param {string} msg */
  function showToast(msg) {
    toastText = msg;
    if (toastEl) toastEl.open = true;
  }

  const STATUS_SCHEME = {
    draft: '10',
    issued: '6',
    paid: '8',
    cancelled: '2'
  };

  let now = new Date();
  let currentMonthPrefix = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
  let currentYearPrefix = `${now.getFullYear()}-`;

  let sellerMap = $derived(new Map(data.sellerProfiles.map((s) => [s.id, s.label])));

  let baseFiltered = $derived.by(() => {
    const q = search.trim().toLowerCase();
    return data.invoices.filter((row) => {
      if (sellerFilter !== 'all' && row.sellerProfileId !== sellerFilter) return false;
      if (clientFilter !== 'all' && row.clientId !== clientFilter) return false;
      if (!q) return true;
      const hay = [
        row.number,
        row.snapshot?.client?.name,
        row.snapshot?.seller?.name,
        ...(row.snapshot?.items ?? []).map((i) => i.description)
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      return hay.includes(q);
    });
  });

  let unpaidFilteredCount = $derived(
    baseFiltered.filter((r) => r.status === 'draft' || r.status === 'issued').length
  );
  let paidFilteredCount = $derived(baseFiltered.filter((r) => r.status === 'paid').length);

  let filtered = $derived.by(() => {
    if (paidFilter === 'unpaid') {
      return baseFiltered.filter((r) => r.status === 'draft' || r.status === 'issued');
    }
    if (paidFilter === 'paid') {
      return baseFiltered.filter((r) => r.status === 'paid');
    }
    return baseFiltered;
  });

  /** @param {CustomEvent<{ selectedItems: HTMLElement[] }>} event */
  function onPaidFilterChange(event) {
    const val = event.detail.selectedItems[0]?.dataset.value;
    if (val === 'all' || val === 'unpaid' || val === 'paid') {
      paidFilter = val;
    }
  }

  /** Summarize totals by currency for a subset of invoices */
  function sumByCurrency(list) {
    /** @type {Map<string, number>} */
    const totals = new Map();
    for (const row of list) {
      if (row.status === 'cancelled') continue;
      totals.set(row.currency, (totals.get(row.currency) ?? 0) + (row.totalCents || 0));
    }
    if (totals.size === 0) return [formatMoney(0, 'EUR')];
    return [...totals.entries()].map(([cur, cents]) => formatMoney(cents, cur));
  }

  let monthTotals = $derived(
    sumByCurrency(data.invoices.filter((r) => (r.issueDate ?? '').startsWith(currentMonthPrefix)))
  );
  let yearTotals = $derived(
    sumByCurrency(data.invoices.filter((r) => (r.issueDate ?? '').startsWith(currentYearPrefix)))
  );
  let unpaidCount = $derived(
    data.invoices.filter((r) => r.status === 'draft' || r.status === 'issued').length
  );

  let needsSetup = $derived(data.sellerProfiles.length === 0 || data.clients.length === 0);

  /** @param {string} id */
  function openPrint(id) {
    window.open(`/invoices/${encodeURIComponent(id)}/print`, '_blank', 'noopener');
  }
</script>

<Seo title={`${inv.title} · ${t.shell.name}`} noindex />

<ui5-toast bind:this={toastEl} placement="BottomCenter" duration="4000">
  {toastText}
</ui5-toast>

<div class="page stack">
  {#if form?.error}
    <ui5-message-strip design="Negative" hide-close-button>{form.error}</ui5-message-strip>
  {/if}

  {#if needsSetup}
    <ui5-message-strip design="Information" hide-close-button>
      {inv.setupPrompt}
      <a class="inline-link" href={resolve('/invoices/settings')}>{inv.nav.settings} →</a>
    </ui5-message-strip>
  {/if}

  <section class="kpi-grid" aria-label={inv.kpiLabel}>
    <ui5-card>
      <div class="kpi-card">
        <span class="kpi-title">{inv.kpi.thisMonth}</span>
        <span class="kpi-value mono">{monthTotals.join(' · ')}</span>
      </div>
    </ui5-card>
    <ui5-card>
      <div class="kpi-card">
        <span class="kpi-title">{inv.kpi.thisYear}</span>
        <span class="kpi-value mono">{yearTotals.join(' · ')}</span>
      </div>
    </ui5-card>
    <ui5-card>
      <div class="kpi-card">
        <span class="kpi-title">{inv.kpi.open}</span>
        <span class="kpi-value mono">{unpaidCount}</span>
      </div>
    </ui5-card>
    <ui5-card>
      <div class="kpi-card">
        <span class="kpi-title">{inv.kpi.totalCount}</span>
        <span class="kpi-value mono">{data.invoices.length}</span>
      </div>
    </ui5-card>
  </section>

  <ui5-card>
    <div class="table-header-bar">
      <div class="table-header-left">
        <span class="table-title">{inv.title}</span>
        <ui5-segmented-button
          accessible-name={inv.filters.status}
          onui5-selection-change={onPaidFilterChange}
        >
          <ui5-segmented-button-item data-value="all" selected={paidFilter === 'all'}>
            {inv.filters.allTab} ({baseFiltered.length})
          </ui5-segmented-button-item>
          <ui5-segmented-button-item data-value="unpaid" selected={paidFilter === 'unpaid'}>
            {inv.filters.unpaidTab} ({unpaidFilteredCount})
          </ui5-segmented-button-item>
          <ui5-segmented-button-item data-value="paid" selected={paidFilter === 'paid'}>
            {inv.filters.paidTab} ({paidFilteredCount})
          </ui5-segmented-button-item>
        </ui5-segmented-button>
      </div>

      <div class="toolbar-actions">
        <ui5-button
          design="Emphasized"
          icon="add"
          {@attach click(() => goto(resolve('/invoices/new')))}
        >
          {inv.actions.newShort}
        </ui5-button>
        <ui5-button
          design="Transparent"
          icon="upload"
          {@attach click(openImportDialog)}
        >
          {inv.csv.importBtn}
        </ui5-button>
        <ui5-button
          design="Transparent"
          icon="download"
          {@attach click(() => (window.location.href = exportHref))}
        >
          {inv.csv.exportBtn}
        </ui5-button>
      </div>
    </div>

    <div class="toolbar">
      <ui5-input
        class="search-input"
        placeholder={inv.filters.searchPlaceholder}
        value={search}
        oninput={(e) => (search = e.currentTarget.value)}
      >
        <ui5-icon slot="icon" name="search"></ui5-icon>
      </ui5-input>

      {#if data.sellerProfiles.length > 0}
        <ui5-select
          accessible-name={inv.filters.seller}
          onui5-change={(e) => (sellerFilter = e.detail.selectedOption.value)}
        >
          <ui5-option value="all" selected={sellerFilter === 'all'}>{inv.filters.allSellers}</ui5-option>
          {#each data.sellerProfiles as sp (sp.id)}
            <ui5-option value={sp.id} selected={sellerFilter === sp.id}>{sp.label}</ui5-option>
          {/each}
        </ui5-select>
      {/if}

      {#if data.clients.length > 0}
        <ui5-select
          accessible-name={inv.filters.client}
          onui5-change={(e) => (clientFilter = e.detail.selectedOption.value)}
        >
          <ui5-option value="all" selected={clientFilter === 'all'}>{inv.filters.allClients}</ui5-option>
          {#each data.clients as cl (cl.id)}
            <ui5-option value={cl.id} selected={clientFilter === cl.id}>{cl.name}</ui5-option>
          {/each}
        </ui5-select>
      {/if}
    </div>

    <div class="table-wrap">
      <ui5-table no-data-text={inv.empty} overflow-mode="Popin">
        <ui5-table-header-row slot="headerRow">
          <ui5-table-header-cell>{inv.columns.number}</ui5-table-header-cell>
          <ui5-table-header-cell>{inv.columns.date}</ui5-table-header-cell>
          <ui5-table-header-cell>{inv.columns.client}</ui5-table-header-cell>
          <ui5-table-header-cell>{inv.columns.seller}</ui5-table-header-cell>
          <ui5-table-header-cell>{inv.columns.total}</ui5-table-header-cell>
          <ui5-table-header-cell>{inv.columns.status}</ui5-table-header-cell>
          <ui5-table-header-cell width="11.5rem" min-width="11.5rem">{inv.columns.actions}</ui5-table-header-cell>
        </ui5-table-header-row>

        {#each filtered as row (row.id)}
          <ui5-table-row>
            <ui5-table-cell>
              <a class="inv-link mono" href={resolve('/invoices/[id]', { id: row.id })}>{row.number}</a>
            </ui5-table-cell>
            <ui5-table-cell>
              <span class="mono">{formatInvoiceDate(row.issueDate)}</span>
            </ui5-table-cell>
            <ui5-table-cell>
              <span>{row.snapshot?.client?.name || '—'}</span>
            </ui5-table-cell>
            <ui5-table-cell>
              <span class="muted">
                {sellerMap.get(row.sellerProfileId) || row.snapshot?.seller?.name || '—'}
              </span>
            </ui5-table-cell>
            <ui5-table-cell>
              <strong class="mono">{formatMoney(row.totalCents, row.currency)}</strong>
            </ui5-table-cell>
            <ui5-table-cell>
              <ui5-tag design="Set2" color-scheme={STATUS_SCHEME[row.status] ?? '10'}>
                {inv.status[row.status] ?? row.status}
              </ui5-tag>
            </ui5-table-cell>
            <ui5-table-cell>
              <div class="row-actions">
                <form method="POST" action="?/duplicate" use:enhance class="inline-form">
                  <input type="hidden" name="id" value={row.id} />
                  <ui5-button
                    type="Submit"
                    design="Transparent"
                    icon="copy"
                    tooltip={inv.actions.duplicateTooltip}
                    accessible-name={inv.actions.duplicateTooltip}
                  ></ui5-button>
                </form>

                <ui5-button
                  design="Transparent"
                  icon="edit"
                  tooltip={inv.actions.open}
                  accessible-name={inv.actions.open}
                  {@attach click(() => goto(resolve('/invoices/[id]', { id: row.id })))}
                ></ui5-button>

                <ui5-button
                  design="Transparent"
                  icon="print"
                  tooltip={inv.actions.print}
                  accessible-name={inv.actions.print}
                  {@attach click(() => openPrint(row.id))}
                ></ui5-button>

                {#if row.status === 'issued'}
                  <form method="POST" action="?/setStatus" use:enhance class="inline-form">
                    <input type="hidden" name="id" value={row.id} />
                    <input type="hidden" name="status" value="paid" />
                    <ui5-button
                      type="Submit"
                      design="Transparent"
                      icon="accept"
                      tooltip={inv.actions.markPaid}
                      accessible-name={inv.actions.markPaid}
                    ></ui5-button>
                  </form>
                {/if}

                {#if row.status === 'draft' || row.status === 'cancelled'}
                  <form method="POST" action="?/delete" use:enhance class="inline-form">
                    <input type="hidden" name="id" value={row.id} />
                    <ui5-button
                      type="Submit"
                      design="Transparent"
                      icon="delete"
                      tooltip={inv.actions.delete}
                      accessible-name={inv.actions.delete}
                    ></ui5-button>
                  </form>
                {/if}
              </div>
            </ui5-table-cell>
          </ui5-table-row>
        {/each}
      </ui5-table>
    </div>
  </ui5-card>
</div>

<ui5-dialog bind:this={importDialog} header-text={inv.csv.dialogTitle}>
  <form
    id="csv-import-form"
    class="import-form"
    method="POST"
    action="?/importCsv"
    enctype="multipart/form-data"
    use:enhance={() => {
      importing = true;
      return async ({ update, result }) => {
        await update({ reset: true });
        importing = false;
        if (result.type === 'success') {
          if (importDialog) importDialog.open = false;
          const d = result.data ?? {};
          showToast(
            inv.csv.resultToast
              .replace('{imported}', String(d.imported ?? 0))
              .replace('{skipped}', String(d.skipped ?? 0))
          );
        }
      };
    }}
  >
    <input type="hidden" name="clientId" value={importClientId} />
    <input type="hidden" name="sellerProfileId" value={importSellerId} />
    <input type="hidden" name="bankAccountId" value={importBankId} />

    <p class="dialog-hint">
      {inv.csv.hint}
      <a class="inline-link" href="/invoices/export?sample=1">{inv.csv.sampleLink}</a>
    </p>

    <div class="field">
      <ui5-label for="csv-file" required show-colon>{inv.csv.fileLabel}</ui5-label>
      <input id="csv-file" name="file" type="file" accept=".csv,text/csv" required />
    </div>

    <div class="field">
      <ui5-label for="csv-client" show-colon>{inv.csv.targetClient}</ui5-label>
      <ui5-select
        id="csv-client"
        onui5-change={(e) => (importClientId = e.detail.selectedOption.value)}
      >
        <ui5-option value="" selected={!importClientId}>{inv.csv.autoMatch}</ui5-option>
        {#each data.clients as cl (cl.id)}
          <ui5-option value={cl.id} selected={importClientId === cl.id}>{cl.name}</ui5-option>
        {/each}
      </ui5-select>
    </div>

    <div class="field">
      <ui5-label for="csv-seller" show-colon>{inv.csv.targetSeller}</ui5-label>
      <ui5-select
        id="csv-seller"
        onui5-change={(e) => {
          importSellerId = e.detail.selectedOption.value;
          importBankId = '';
        }}
      >
        <ui5-option value="" selected={!importSellerId}>{inv.csv.autoMatch}</ui5-option>
        {#each data.sellerProfiles as sp (sp.id)}
          <ui5-option value={sp.id} selected={importSellerId === sp.id}>{sp.label}</ui5-option>
        {/each}
      </ui5-select>
    </div>

    {#if importBanks.length > 0}
      <div class="field">
        <ui5-label for="csv-bank" show-colon>{inv.csv.targetBank}</ui5-label>
        <ui5-select
          id="csv-bank"
          onui5-change={(e) => (importBankId = e.detail.selectedOption.value)}
        >
          <ui5-option value="" selected={!importBankId}>{inv.csv.autoMatch}</ui5-option>
          {#each importBanks as ba (ba.id)}
            <ui5-option value={ba.id} selected={importBankId === ba.id}>{ba.label} ({ba.currency})</ui5-option>
          {/each}
        </ui5-select>
      </div>
    {/if}
  </form>

  <div slot="footer" class="dialog-footer">
    <ui5-button design="Transparent" {@attach click(() => importDialog && (importDialog.open = false))}>
      {inv.csv.cancelBtn}
    </ui5-button>
    <ui5-button
      type="Submit"
      form="csv-import-form"
      design="Emphasized"
      icon="upload"
      disabled={importing}
    >
      {importing ? inv.csv.importing : inv.csv.importBtn}
    </ui5-button>
  </div>
</ui5-dialog>

<style>
  .stack {
    display: flex;
    flex-direction: column;
    gap: 1.25rem;
  }

  .inline-link {
    margin-left: 0.5rem;
    color: var(--sapLinkColor);
    font-family: var(--sapFontBoldFamily);
  }

  .kpi-grid {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(13rem, 1fr));
    gap: 1rem;
  }

  .kpi-card {
    padding: 1rem 1.25rem;
    display: flex;
    flex-direction: column;
    gap: 0.35rem;
  }

  .kpi-title {
    font-size: var(--sapFontSmallSize);
    color: var(--sapContent_LabelColor);
  }

  .kpi-value {
    font-size: 1.5rem;
    font-family: var(--sapFontBoldFamily);
    color: var(--sapTitleColor);
  }

  .table-header-bar {
    padding: 0.875rem 1rem;
    border-bottom: 1px solid var(--sapGroup_TitleBorderColor);
    display: flex;
    flex-wrap: wrap;
    justify-content: space-between;
    align-items: center;
    gap: 0.75rem;
  }

  .table-header-left {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.875rem;
  }

  .table-title {
    font-family: var(--sapFontBoldFamily);
    font-size: var(--sapFontLargeSize);
    color: var(--sapTitleColor);
    padding-inline-end: 0.75rem;
    border-inline-end: 1px solid var(--sapGroup_TitleBorderColor);
  }

  .toolbar-actions {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.375rem;
  }

  .toolbar {
    padding: 0.75rem 1rem;
    display: flex;
    flex-wrap: wrap;
    gap: 0.75rem;
    align-items: center;
  }

  .search-input {
    flex: 1 1 14rem;
  }

  .import-form {
    display: flex;
    flex-direction: column;
    gap: 0.875rem;
    width: min(26rem, 85vw);
    padding: 0.25rem 0;
  }

  .dialog-hint {
    margin: 0;
    font-size: var(--sapFontSmallSize);
    color: var(--sapContent_LabelColor);
    line-height: 1.45;
  }

  .field {
    display: flex;
    flex-direction: column;
    gap: 0.25rem;
  }

  .field ui5-select {
    width: 100%;
  }

  .dialog-footer {
    display: flex;
    justify-content: flex-end;
    gap: 0.5rem;
    padding: 0.5rem 0;
    width: 100%;
  }

  .table-wrap {
    padding: 0 0.5rem 0.75rem;
    overflow-x: auto;
  }

  .inv-link {
    color: var(--sapLinkColor);
    text-decoration: none;
    font-family: var(--sapFontBoldFamily);
  }

  .inv-link:hover {
    text-decoration: underline;
  }

  .mono {
    font-variant-numeric: tabular-nums;
  }

  .muted {
    color: var(--sapContent_LabelColor);
  }

  .row-actions {
    display: flex;
    align-items: center;
    flex-wrap: nowrap;
    gap: 0.125rem;
    padding-inline-end: 0.25rem;
  }

  .inline-form {
    display: inline-flex;
    margin: 0;
  }
</style>
