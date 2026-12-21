<script>
  import '@ui5/webcomponents/dist/Input.js';
  import '@ui5/webcomponents/dist/Label.js';
  import '@ui5/webcomponents/dist/MessageStrip.js';
  import '@ui5/webcomponents-icons/dist/log.js';
  import '@ui5/webcomponents-icons/dist/add-employee.js';

  import { goto, invalidateAll } from '$app/navigation';
  import Seo from '#lib/components/Seo.svelte';
  import { click } from '#lib/attachments.js';
  import { authClient } from '#lib/auth-client.js';
  import { getSettings } from '#lib/settings.svelte.js';

  let { data } = $props();

  const settings = getSettings();
  let t = $derived(settings.t);
  let a = $derived(t.auth);

  let mode = $state('signin'); // 'signin' | 'signup'
  let name = $state('');
  let email = $state('');
  let password = $state('');
  let loading = $state(false);
  let errorMessage = $state('');

  const PROVIDER_LABELS = {
    google: 'Google',
    github: 'GitHub',
    linkedin: 'LinkedIn',
    apple: 'Apple'
  };

  /** @param {SubmitEvent} event */
  async function handleSubmit(event) {
    event.preventDefault();
    errorMessage = '';
    loading = true;

    try {
      if (mode === 'signup') {
        const res = await authClient.signUp.email({
          name: name.trim() || email.split('@')[0],
          email: email.trim(),
          password
        });
        if (res.error) {
          errorMessage = res.error.message || a.genericError;
          return;
        }
      } else {
        const res = await authClient.signIn.email({
          email: email.trim(),
          password
        });
        if (res.error) {
          errorMessage = res.error.message || a.invalidCredentials;
          return;
        }
      }

      await invalidateAll();
      await goto(data.next);
    } catch (err) {
      errorMessage = err instanceof Error ? err.message : a.genericError;
    } finally {
      loading = false;
    }
  }

  /** @param {'google' | 'github' | 'linkedin' | 'apple'} provider */
  async function signInWithProvider(provider) {
    errorMessage = '';
    loading = true;
    try {
      const res = await authClient.signIn.social({
        provider,
        callbackURL: data.next
      });
      if (res?.error) {
        errorMessage = res.error.message || a.genericError;
        loading = false;
      }
    } catch (err) {
      errorMessage = err instanceof Error ? err.message : a.genericError;
      loading = false;
    }
  }

  /** @param {CustomEvent<{ selectedItems: HTMLElement[] }>} event */
  function onModeChange(event) {
    const val = event.detail.selectedItems[0]?.dataset.value;
    if (val === 'signin' || val === 'signup') {
      mode = val;
      errorMessage = '';
    }
  }
</script>

<Seo title={`${a.title} · ${t.shell.name}`} noindex />

<div class="page auth-wrap">
  <ui5-card class="auth-card">
    <ui5-card-header
      slot="header"
      title-text={mode === 'signin' ? a.signInTitle : a.signUpTitle}
      subtitle-text={a.subtitle}
    >
      <ui5-icon slot="avatar" name={mode === 'signin' ? 'log' : 'add-employee'}></ui5-icon>
    </ui5-card-header>

    <div class="auth-body">
      {#if data.emailAuthEnabled}
        <ui5-segmented-button class="mode-switch" onui5-selection-change={onModeChange}>
          <ui5-segmented-button-item data-value="signin" selected={mode === 'signin'}>
            {a.signInTab}
          </ui5-segmented-button-item>
          <ui5-segmented-button-item data-value="signup" selected={mode === 'signup'}>
            {a.signUpTab}
          </ui5-segmented-button-item>
        </ui5-segmented-button>
      {/if}

      {#if data.inviteOnly && (!data.emailAuthEnabled || mode === 'signup')}
        <ui5-message-strip design="Information" hide-close-button>
          {a.inviteOnlyNotice}
        </ui5-message-strip>
      {/if}

      {#if errorMessage}
        <ui5-message-strip design="Negative" hide-close-button>
          {errorMessage}
        </ui5-message-strip>
      {/if}

      {#if data.enabledProviders.length > 0}
        <div class="oauth-list">
          {#each data.enabledProviders as provider (provider)}
            <ui5-button
              design={data.emailAuthEnabled ? 'Default' : 'Emphasized'}
              class="full-btn"
              disabled={loading}
              {@attach click(() => signInWithProvider(provider))}
            >
              {a.continueWith} {PROVIDER_LABELS[provider]}
            </ui5-button>
          {/each}
        </div>
        {#if data.emailAuthEnabled}
          <div class="divider"><span>{a.orEmail}</span></div>
        {/if}
      {:else if !data.emailAuthEnabled}
        <ui5-message-strip design="Critical" hide-close-button>
          {a.noProvidersNotice}
        </ui5-message-strip>
      {/if}

      {#if data.emailAuthEnabled}
        <form class="auth-form" onsubmit={handleSubmit}>
          {#if mode === 'signup'}
            <div class="field">
              <ui5-label for="auth-name" show-colon>{a.name}</ui5-label>
              <ui5-input
                id="auth-name"
                value={name}
                oninput={(e) => (name = e.currentTarget.value)}
                placeholder={a.namePlaceholder}
                disabled={loading}
              ></ui5-input>
            </div>
          {/if}

          <div class="field">
            <ui5-label for="auth-email" required show-colon>{a.email}</ui5-label>
            <ui5-input
              id="auth-email"
              type="Email"
              value={email}
              oninput={(e) => (email = e.currentTarget.value)}
              placeholder="name@example.com"
              required
              disabled={loading}
            ></ui5-input>
          </div>

          <div class="field">
            <ui5-label for="auth-password" required show-colon>{a.password}</ui5-label>
            <ui5-input
              id="auth-password"
              type="Password"
              value={password}
              oninput={(e) => (password = e.currentTarget.value)}
              placeholder={a.passwordPlaceholder}
              required
              disabled={loading}
            ></ui5-input>
          </div>

          <ui5-button
            type="Submit"
            design="Emphasized"
            class="full-btn"
            disabled={loading}
          >
            {loading ? a.loading : mode === 'signin' ? a.signInButton : a.signUpButton}
          </ui5-button>
        </form>
      {/if}
    </div>
  </ui5-card>
</div>

<style>
  .auth-wrap {
    display: flex;
    justify-content: center;
    padding-top: 2.5rem;
    padding-bottom: 3rem;
  }

  .auth-card {
    width: 100%;
    max-width: 27rem;
  }

  .auth-body {
    padding: 0 1.25rem 1.5rem;
    display: flex;
    flex-direction: column;
    gap: 1rem;
  }

  .mode-switch {
    width: 100%;
  }

  .oauth-list {
    display: flex;
    flex-direction: column;
    gap: 0.5rem;
  }

  .full-btn {
    width: 100%;
  }

  .divider {
    display: flex;
    align-items: center;
    gap: 0.75rem;
    color: var(--sapContent_LabelColor);
    font-size: var(--sapFontSmallSize);
  }

  .divider::before,
  .divider::after {
    content: '';
    flex: 1;
    height: 1px;
    background: var(--sapGroup_TitleBorderColor);
  }

  .auth-form {
    display: flex;
    flex-direction: column;
    gap: 0.875rem;
  }

  .field {
    display: flex;
    flex-direction: column;
    gap: 0.25rem;
  }

  .field ui5-input {
    width: 100%;
  }
</style>
