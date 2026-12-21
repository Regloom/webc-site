<script>
  import '../app.css';
  import '#lib/ui5.js';

  import { untrack } from 'svelte';
  import { goto, invalidateAll } from '$app/navigation';
  import { resolve } from '$app/paths';
  import { page } from '$app/state';
  import { click, openLink } from '#lib/attachments.js';
  import { authClient } from '#lib/auth-client.js';
  import { CONTACTS, LANGS, THEMES } from '#lib/config.js';
  import { Settings, setSettings } from '#lib/settings.svelte.js';
  import { jsonLdScript, structuredData } from '#lib/structured-data.js';

  let { data, children } = $props();

  // Preferences come from cookies on the first request; afterwards the client owns them.
  const settings = setSettings(untrack(() => new Settings(data.lang, data.theme)));
  let t = $derived(settings.t);

  /** @type {HTMLElement & { open: boolean, opener: HTMLElement }} */
  let popover;

  const links = [
    { id: 'email', icon: 'email', href: `mailto:${CONTACTS.email}` },
    { id: 'linkedin', icon: 'business-card', href: CONTACTS.linkedin },
    { id: 'telegram', icon: 'paper-plane', href: CONTACTS.telegram },
    { id: 'cv', icon: 'download', href: CONTACTS.cv }
  ];

  /** @param {CustomEvent<{ targetRef: HTMLElement }>} event */
  function toggleProfile(event) {
    popover.opener = event.detail.targetRef;
    popover.open = !popover.open;
  }

  /** @param {CustomEvent<{ item: HTMLElement }>} event */
  function openContact(event) {
    const href = event.detail.item.dataset.href;
    if (href) openLink(href);
  }

  /** @param {CustomEvent<{ selectedItems: HTMLElement[] }>} event */
  const selected = (event) => event.detail.selectedItems[0]?.dataset.value ?? '';

  function navigateBack() {
    if (page.url.pathname.startsWith('/invoices/')) {
      goto(resolve('/invoices'));
    } else {
      goto(resolve('/'));
    }
  }

  async function handleSignOut() {
    if (popover) popover.open = false;
    await authClient.signOut();
    await invalidateAll();
    if (page.url.pathname.startsWith('/invoices')) {
      await goto(resolve('/'));
    }
  }

  /** @param {string} path */
  function navigateFromPopover(path) {
    if (popover) popover.open = false;
    goto(path);
  }

  let userInitials = $derived.by(() => {
    const source = data.user?.name || data.user?.email || '';
    if (!source) return 'ET';
    const parts = source.trim().split(/\s+/).filter(Boolean);
    if (parts.length >= 2) return (parts[0][0] + parts[1][0]).toUpperCase();
    return source.slice(0, 2).toUpperCase();
  });
</script>

<svelte:head>
  <!-- JSON-LD built from our own static data; jsonLdScript escapes `<` -->
  {@html jsonLdScript(structuredData(t, settings.lang))}
</svelte:head>

<ui5-shellbar
  primary-title={t.shell.name}
  secondary-title={t.shell.role}
  onui5-profile-click={toggleProfile}
  onui5-logo-click={() => goto(resolve('/'))}
>
  <img slot="logo" class="logo" src="/logo.svg" alt={t.shell.home} width="28" height="28" />

  {#if page.url.pathname !== '/'}
    <ui5-button slot="startButton" icon="nav-back" tooltip={t.shell.back} accessible-name={t.shell.back} {@attach click(navigateBack)}></ui5-button>
  {/if}

  <ui5-avatar slot="profile" initials={userInitials} color-scheme={data.user ? 'Accent8' : 'Accent6'} accessible-name={t.shell.profileMenu}></ui5-avatar>
</ui5-shellbar>

<ui5-popover bind:this={popover} placement="Bottom" horizontal-align="End" accessible-name={t.shell.profileMenu}>
  <div class="profile">
    <ui5-avatar initials={userInitials} size="M" color-scheme={data.user ? 'Accent8' : 'Accent6'}></ui5-avatar>
    <div>
      <div class="profile-name">{data.user ? data.user.name : t.shell.name}</div>
      <div class="profile-role">{data.user ? data.user.email : t.shell.role}</div>
    </div>
  </div>

  <div class="account-actions">
    {#if data.user}
      <ui5-button design="Transparent" icon="money-bills" {@attach click(() => navigateFromPopover(resolve('/invoices')))}>
        {t.shell.invoices}
      </ui5-button>
      <ui5-button design="Transparent" icon="log" {@attach click(handleSignOut)}>
        {t.shell.signOut}
      </ui5-button>
    {:else}
      <ui5-button design="Emphasized" icon="log" class="full-width-btn" {@attach click(() => navigateFromPopover(resolve('/login')))}>
        {t.shell.signIn}
      </ui5-button>
    {/if}
  </div>

  <div class="setting">
    <span class="setting-label" id="theme-label">{t.shell.appearance}</span>
    <ui5-segmented-button accessible-name-ref="theme-label" onui5-selection-change={(e) => settings.setTheme(selected(e))}>
      {#each THEMES as theme (theme)}
        <ui5-segmented-button-item data-value={theme} selected={settings.theme === theme}>{t.shell.themes[theme]}</ui5-segmented-button-item>
      {/each}
    </ui5-segmented-button>
  </div>

  <div class="setting">
    <span class="setting-label" id="lang-label">{t.shell.language}</span>
    <ui5-segmented-button accessible-name-ref="lang-label" onui5-selection-change={(e) => settings.setLang(selected(e))}>
      {#each LANGS as lang (lang)}
        <ui5-segmented-button-item data-value={lang} selected={settings.lang === lang}>{lang.toUpperCase()}</ui5-segmented-button-item>
      {/each}
    </ui5-segmented-button>
  </div>

  <div class="setting">
    <span class="setting-label" id="contact-label">{t.shell.contact}</span>
  </div>
  <ui5-list accessible-name-ref="contact-label" separators="None" onui5-item-click={openContact}>
    {#each links as link (link.id)}
      <ui5-li icon={link.icon} data-href={link.href}>{t.tiles[link.id].title}</ui5-li>
    {/each}
  </ui5-list>
</ui5-popover>

<main>
  {@render children()}
</main>

<footer>
  <span>© {new Date().getFullYear()} {t.shell.name}</span>
  <span>
    {t.shell.builtWith} ·
    <a href={CONTACTS.repo} target="_blank" rel="noopener noreferrer">{t.shell.source}</a> ·
    <a href={resolve('/privacy')}>{t.shell.privacy}</a>
  </span>
</footer>

<style>
  .logo {
    flex: none;
    width: 1.75rem;
    height: 1.75rem;
  }

  .profile {
    display: flex;
    align-items: center;
    gap: 0.75rem;
    padding: 0.25rem 0.25rem 1rem;
    border-bottom: 1px solid var(--sapGroup_TitleBorderColor);
  }

  .profile-name {
    font-family: var(--sapFontBoldFamily);
    font-size: var(--sapFontLargeSize);
    color: var(--sapTextColor);
  }

  .profile-role {
    font-size: var(--sapFontSmallSize);
    color: var(--sapContent_LabelColor);
  }

  .account-actions {
    display: flex;
    flex-wrap: wrap;
    gap: 0.375rem;
    padding: 0.75rem 0.25rem;
    border-bottom: 1px solid var(--sapGroup_TitleBorderColor);
  }

  .full-width-btn {
    width: 100%;
  }

  .setting {
    display: flex;
    flex-direction: column;
    gap: 0.375rem;
    padding: 0.75rem 0.25rem 0;
  }

  .setting-label {
    font-size: var(--sapFontSmallSize);
    color: var(--sapContent_LabelColor);
  }

  ui5-list {
    margin-top: 0.25rem;
  }

  footer {
    box-sizing: border-box;
    max-width: var(--page-width);
    margin: 0 auto;
    padding: 1.5rem var(--page-gutter) 2rem;
    display: flex;
    flex-wrap: wrap;
    justify-content: space-between;
    gap: 0.5rem;
    font-size: var(--sapFontSmallSize);
    color: var(--sapContent_LabelColor);
  }

  footer a {
    color: var(--sapLinkColor);
  }
</style>
