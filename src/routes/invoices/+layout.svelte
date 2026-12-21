<script>
  import '#lib/ui5-invoices.js';

  import { page } from '$app/state';
  import { resolve } from '$app/paths';
  import { getSettings } from '#lib/settings.svelte.js';

  let { children } = $props();

  const settings = getSettings();
  let t = $derived(settings.t);
  let inv = $derived(t.invoices);

  let pathname = $derived(page.url.pathname);
</script>

<nav class="subnav" aria-label={inv.navLabel}>
  <div class="subnav-inner">
    <a class={['subnav-link', { active: !pathname.startsWith('/invoices/settings') }]} href={resolve('/invoices')}>
      <ui5-icon name="document-text" aria-hidden="true"></ui5-icon>
      <span>{inv.nav.list}</span>
    </a>
    <a class={['subnav-link', { active: pathname.startsWith('/invoices/settings') }]} href={resolve('/invoices/settings')}>
      <ui5-icon name="settings" aria-hidden="true"></ui5-icon>
      <span>{inv.nav.settings}</span>
    </a>
  </div>
</nav>

{@render children()}

<style>
  .subnav {
    background: var(--sapObjectHeader_Background);
    border-bottom: 1px solid var(--sapGroup_TitleBorderColor);
  }

  .subnav-inner {
    box-sizing: border-box;
    max-width: var(--page-width);
    margin: 0 auto;
    padding: 0 var(--page-gutter);
    display: flex;
    gap: 0.25rem;
    overflow-x: auto;
  }

  .subnav-link {
    display: inline-flex;
    align-items: center;
    gap: 0.5rem;
    padding: 0.75rem 1rem;
    color: var(--sapContent_LabelColor);
    text-decoration: none;
    font-size: var(--sapFontSize);
    border-bottom: 2px solid transparent;
    white-space: nowrap;
    transition: color 0.15s, border-color 0.15s;
  }

  .subnav-link:hover {
    color: var(--sapTextColor);
  }

  .subnav-link.active {
    color: var(--sapSelectedColor);
    border-bottom-color: var(--sapSelectedColor);
    font-family: var(--sapFontBoldFamily);
  }

  .subnav-link ui5-icon {
    width: 1rem;
    height: 1rem;
    color: currentColor;
  }
</style>
