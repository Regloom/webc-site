<script>
  import PageHeader from '#lib/components/PageHeader.svelte';
  import Seo from '#lib/components/Seo.svelte';
  import { CONTACTS } from '#lib/config.js';
  import { getSettings } from '#lib/settings.svelte.js';

  const settings = getSettings();
  let t = $derived(settings.t);
  let p = $derived(t.privacy);
</script>

<Seo title={`${p.title} · ${t.shell.name}`} description={p.description} />

<PageHeader title={p.title} subtitle={p.subtitle} icon="official-service" />

<div class="page stack">
  {#each p.sections as section (section.title)}
    <ui5-card>
      <ui5-card-header slot="header" title-text={section.title}></ui5-card-header>
      <div class="card-body">
        {#each section.paragraphs as paragraph, idx (idx)}
          <p>{paragraph}</p>
        {/each}
      </div>
    </ui5-card>
  {/each}

  <ui5-card>
    <ui5-card-header slot="header" title-text={p.contactTitle}></ui5-card-header>
    <div class="card-body">
      <p>
        {p.contactText}
        <a href={`mailto:${CONTACTS.email}`}>{CONTACTS.email}</a>.
      </p>
    </div>
  </ui5-card>
</div>

<style>
  .stack {
    display: flex;
    flex-direction: column;
    gap: 1rem;
  }

  a {
    color: var(--sapLinkColor);
  }
</style>
