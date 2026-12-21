<script>
  import { enhance } from '$app/forms';
  import Seo from '#lib/components/Seo.svelte';
  import { click } from '#lib/attachments.js';
  import {
    BANK_FIELD_PRESETS,
    centsToInput,
    CURRENCY_CODES,
    validateLogoDataUrl
  } from '#lib/invoices/calculations.js';
  import { DEFAULT_TEMPLATE_ID, INVOICE_TEMPLATES } from '#lib/invoices/templates/index.js';
  import { getSettings } from '#lib/settings.svelte.js';

  let { data, form } = $props();

  const settings = getSettings();
  let t = $derived(settings.t);
  let st = $derived(t.invoices.settings);

  // ---------------- Seller Profile form state ----------------
  let sellerId = $state('');
  let sellerLabel = $state('');
  let sellerLegalName = $state('');
  let sellerAddress = $state('');
  let sellerPhone = $state('');
  let sellerEmail = $state('');
  let sellerTaxNo = $state('');
  let sellerRegNo = $state('');
  let sellerIsDefault = $state(false);
  let sellerLogoDataUrl = $state('');
  let sellerLogoAction = $state('keep'); // 'keep' | 'set' | 'clear'
  let logoError = $state('');

  function resetSellerForm() {
    sellerId = '';
    sellerLabel = '';
    sellerLegalName = '';
    sellerAddress = '';
    sellerPhone = '';
    sellerEmail = '';
    sellerTaxNo = '';
    sellerRegNo = '';
    sellerIsDefault = false;
    sellerLogoDataUrl = '';
    sellerLogoAction = 'clear';
    logoError = '';
  }

  function editSeller(sp) {
    sellerId = sp.id;
    sellerLabel = sp.label;
    sellerLegalName = sp.legalName;
    sellerAddress = sp.address;
    sellerPhone = sp.phone;
    sellerEmail = sp.email;
    sellerTaxNo = sp.taxNo;
    sellerRegNo = sp.regNo;
    sellerIsDefault = Boolean(sp.isDefault);
    sellerLogoDataUrl = sp.logoDataUrl ?? '';
    sellerLogoAction = 'keep';
    logoError = '';
  }

  /** @param {Event} event */
  function onLogoFileChange(event) {
    const input = /** @type {HTMLInputElement} */ (event.currentTarget);
    const file = input.files?.[0];
    logoError = '';
    if (!file) return;

    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result ?? '');
      const check = validateLogoDataUrl(result);
      if (!check.ok) {
        logoError = check.error;
        return;
      }
      sellerLogoDataUrl = check.value ?? '';
      sellerLogoAction = 'set';
    };
    reader.readAsDataURL(file);
  }

  // ---------------- Bank Account form state ----------------
  let bankFieldKey = 1;
  let bankId = $state('');
  let bankSellerId = $state('');
  let bankLabel = $state('');
  let bankCurrency = $state('EUR');
  let bankIsDefault = $state(false);
  let bankFields = $state(
    BANK_FIELD_PRESETS.sepa.map((f) => ({ key: bankFieldKey++, ...f }))
  );

  function resetBankForm(defaultSellerId = data.sellerProfiles[0]?.id ?? '') {
    bankId = '';
    bankSellerId = defaultSellerId;
    bankLabel = '';
    bankCurrency = 'EUR';
    bankIsDefault = false;
    bankFields = BANK_FIELD_PRESETS.sepa.map((f) => ({ key: bankFieldKey++, ...f }));
  }

  function editBank(ba) {
    bankId = ba.id;
    bankSellerId = ba.sellerProfileId;
    bankLabel = ba.label;
    bankCurrency = ba.currency;
    bankIsDefault = Boolean(ba.isDefault);
    bankFields = (ba.fields?.length ? ba.fields : BANK_FIELD_PRESETS.sepa).map((f) => ({
      key: bankFieldKey++,
      label: f.label ?? '',
      value: f.value ?? '',
      mono: Boolean(f.mono)
    }));
  }

  /** @param {'sepa' | 'swift'} preset */
  function applyBankPreset(preset) {
    bankFields = BANK_FIELD_PRESETS[preset].map((f) => ({ key: bankFieldKey++, ...f }));
  }

  function addBankField() {
    bankFields = [...bankFields, { key: bankFieldKey++, label: '', value: '', mono: false }];
  }

  /** @param {number} key */
  function removeBankField(key) {
    bankFields = bankFields.filter((f) => f.key !== key);
  }

  let bankFieldsJson = $derived(
    JSON.stringify(bankFields.map(({ label, value, mono }) => ({ label, value, mono })))
  );

  // ---------------- Client form state ----------------
  let clientId = $state('');
  let clientName = $state('');
  let clientAddress = $state('');
  let clientPhone = $state('');
  let clientEmail = $state('');
  let clientTaxNo = $state('');
  let clientCurrency = $state('EUR');
  let clientRate = $state('50.00');
  let clientUnit = $state('Hours');
  let clientDescription = $state('');
  let clientSellerId = $state('');
  let clientBankId = $state('');
  let clientTemplateId = $state(DEFAULT_TEMPLATE_ID);
  let clientNotes = $state('');

  let clientSellerBanks = $derived(
    clientSellerId ? data.bankAccounts.filter((b) => b.sellerProfileId === clientSellerId) : data.bankAccounts
  );

  function resetClientForm() {
    clientId = '';
    clientName = '';
    clientAddress = '';
    clientPhone = '';
    clientEmail = '';
    clientTaxNo = '';
    clientCurrency = 'EUR';
    clientRate = '50.00';
    clientUnit = 'Hours';
    clientDescription = '';
    clientSellerId = data.sellerProfiles[0]?.id ?? '';
    clientBankId = '';
    clientTemplateId = DEFAULT_TEMPLATE_ID;
    clientNotes = '';
  }

  function editClient(cl) {
    clientId = cl.id;
    clientName = cl.name;
    clientAddress = cl.address;
    clientPhone = cl.phone;
    clientEmail = cl.email;
    clientTaxNo = cl.taxNo;
    clientCurrency = cl.defaultCurrency || 'EUR';
    clientRate = cl.defaultRateCents ? centsToInput(cl.defaultRateCents) : '0.00';
    clientUnit = cl.defaultUnit || 'Hours';
    clientDescription = cl.defaultDescription || '';
    clientSellerId = cl.defaultSellerProfileId || '';
    clientBankId = cl.defaultBankAccountId || '';
    clientTemplateId = cl.defaultTemplateId || DEFAULT_TEMPLATE_ID;
    clientNotes = cl.notes || '';
  }

  let sellerNames = $derived(new Map(data.sellerProfiles.map((s) => [s.id, s.label])));

  /** @type {(HTMLElement & { open: boolean }) | null} */
  let toastEl = $state(null);
  let toastText = $state('');

  /** @param {string} msg */
  function showToast(msg) {
    toastText = msg;
    if (toastEl) toastEl.open = true;
  }
</script>

<Seo title={`${st.title} · ${t.shell.name}`} noindex />

<ui5-toast bind:this={toastEl} placement="BottomCenter" duration="3000">
  {toastText || st.saved}
</ui5-toast>

<div class="page stack">
  {#if form?.error}
    <ui5-message-strip design="Negative" hide-close-button>{form.error}</ui5-message-strip>
  {/if}

  <ui5-tabcontainer
    class="fiori-tabs"
    tab-layout="Inline"
    header-background-design="Transparent"
    content-background-design="Transparent"
  >
    <!-- TAB 1: Seller Profiles (ИП) & Bank Accounts -->
    <ui5-tab text={st.tabs.sellers} selected>
      <div class="split">
        <div class="col stack">
          <ui5-card>
            <ui5-card-header
              slot="header"
              title-text={sellerId ? st.editSeller : st.addSeller}
            >
              {#if sellerId}
                <ui5-button slot="action" design="Transparent" {@attach click(resetSellerForm)}>
                  {st.newBtn}
                </ui5-button>
              {/if}
            </ui5-card-header>

            <form
              class="form-body"
              method="POST"
              action="?/saveSeller"
              use:enhance={() => async ({ update, result }) => {
                await update({ reset: false });
                if (result.type === 'success') {
                  resetSellerForm();
                  showToast(st.messages.sellerSaved);
                }
              }}
            >
              <input type="hidden" name="id" value={sellerId} />
              <input type="hidden" name="label" value={sellerLabel} />
              <input type="hidden" name="legalName" value={sellerLegalName} />
              <input type="hidden" name="address" value={sellerAddress} />
              <input type="hidden" name="phone" value={sellerPhone} />
              <input type="hidden" name="email" value={sellerEmail} />
              <input type="hidden" name="taxNo" value={sellerTaxNo} />
              <input type="hidden" name="regNo" value={sellerRegNo} />
              <input type="hidden" name="logoAction" value={sellerLogoAction} />
              <input type="hidden" name="logoDataUrl" value={sellerLogoDataUrl} />
              <input type="hidden" name="isDefault" value={sellerIsDefault ? '1' : '0'} />

              <div class="grid-2">
                <div class="field">
                  <ui5-label for="sp-label" required show-colon>{st.fields.label}</ui5-label>
                  <ui5-input
                    id="sp-label"
                    value={sellerLabel}
                    placeholder="IE Armenia"
                    required
                    oninput={(e) => (sellerLabel = e.currentTarget.value)}
                  ></ui5-input>
                </div>

                <div class="field">
                  <ui5-label for="sp-legal" required show-colon>{st.fields.legalName}</ui5-label>
                  <ui5-input
                    id="sp-legal"
                    value={sellerLegalName}
                    placeholder="IE John Doe"
                    required
                    oninput={(e) => (sellerLegalName = e.currentTarget.value)}
                  ></ui5-input>
                </div>

                <div class="field full">
                  <ui5-label for="sp-addr" show-colon>{st.fields.address}</ui5-label>
                  <ui5-textarea
                    id="sp-addr"
                    rows="3"
                    value={sellerAddress}
                    oninput={(e) => (sellerAddress = e.currentTarget.value)}
                  ></ui5-textarea>
                </div>

                <div class="field">
                  <ui5-label for="sp-phone" show-colon>{st.fields.phone}</ui5-label>
                  <ui5-input
                    id="sp-phone"
                    value={sellerPhone}
                    oninput={(e) => (sellerPhone = e.currentTarget.value)}
                  ></ui5-input>
                </div>

                <div class="field">
                  <ui5-label for="sp-email" show-colon>{st.fields.email}</ui5-label>
                  <ui5-input
                    id="sp-email"
                    type="Email"
                    value={sellerEmail}
                    oninput={(e) => (sellerEmail = e.currentTarget.value)}
                  ></ui5-input>
                </div>

                <div class="field">
                  <ui5-label for="sp-tax" show-colon>{st.fields.taxNo}</ui5-label>
                  <ui5-input
                    id="sp-tax"
                    value={sellerTaxNo}
                    oninput={(e) => (sellerTaxNo = e.currentTarget.value)}
                  ></ui5-input>
                </div>

                <div class="field">
                  <ui5-label for="sp-reg" show-colon>{st.fields.regNo}</ui5-label>
                  <ui5-input
                    id="sp-reg"
                    value={sellerRegNo}
                    oninput={(e) => (sellerRegNo = e.currentTarget.value)}
                  ></ui5-input>
                </div>

                <div class="field full">
                  <ui5-label for="sp-logo" show-colon>{st.fields.logo}</ui5-label>
                  <div class="logo-row">
                    <input id="sp-logo" type="file" accept="image/png,image/jpeg,image/webp" onchange={onLogoFileChange} />
                    {#if sellerLogoDataUrl}
                      <img class="logo-preview" src={sellerLogoDataUrl} alt="Logo preview" />
                      <ui5-button
                        design="Transparent"
                        icon="delete"
                        {@attach click(() => {
                          sellerLogoDataUrl = '';
                          sellerLogoAction = 'clear';
                        })}
                      >{st.clearLogo}</ui5-button>
                    {/if}
                  </div>
                  {#if logoError}
                    <span class="err-text">{logoError}</span>
                  {/if}
                </div>

                <div class="field full">
                  <ui5-checkbox
                    text={st.fields.isDefault}
                    checked={sellerIsDefault}
                    onui5-change={(e) => (sellerIsDefault = e.currentTarget.checked)}
                  ></ui5-checkbox>
                </div>
              </div>

              <div class="form-actions">
                <ui5-button type="Submit" design="Emphasized" icon="save">{st.saveBtn}</ui5-button>
              </div>
            </form>
          </ui5-card>

          <!-- Bank Account editor -->
          <ui5-card>
            <ui5-card-header
              slot="header"
              title-text={bankId ? st.editBank : st.addBank}
            >
              {#if bankId}
                <ui5-button slot="action" design="Transparent" {@attach click(() => resetBankForm())}>
                  {st.newBtn}
                </ui5-button>
              {/if}
            </ui5-card-header>

            {#if data.sellerProfiles.length === 0}
              <div class="form-body muted">{st.createSellerFirst}</div>
            {:else}
              <form
                class="form-body"
                method="POST"
                action="?/saveBank"
                use:enhance={() => async ({ update, result }) => {
                  await update({ reset: false });
                  if (result.type === 'success') {
                    resetBankForm(bankSellerId);
                    showToast(st.messages.bankSaved);
                  }
                }}
              >
                <input type="hidden" name="id" value={bankId} />
                <input type="hidden" name="label" value={bankLabel} />
                <input type="hidden" name="sellerProfileId" value={bankSellerId || data.sellerProfiles[0]?.id} />
                <input type="hidden" name="currency" value={bankCurrency} />
                <input type="hidden" name="fieldsJson" value={bankFieldsJson} />
                <input type="hidden" name="isDefault" value={bankIsDefault ? '1' : '0'} />

                <div class="grid-2">
                  <div class="field">
                    <ui5-label for="ba-seller" required show-colon>{st.fields.sellerProfile}</ui5-label>
                    <ui5-select
                      id="ba-seller"
                      onui5-change={(e) => (bankSellerId = e.detail.selectedOption.value)}
                    >
                      {#each data.sellerProfiles as sp (sp.id)}
                        <ui5-option
                          value={sp.id}
                          selected={(bankSellerId || data.sellerProfiles[0]?.id) === sp.id}
                        >
                          {sp.label}
                        </ui5-option>
                      {/each}
                    </ui5-select>
                  </div>

                  <div class="field">
                    <ui5-label for="ba-currency" show-colon>{st.fields.currency}</ui5-label>
                    <ui5-select
                      id="ba-currency"
                      onui5-change={(e) => (bankCurrency = e.detail.selectedOption.value)}
                    >
                      {#each CURRENCY_CODES as code (code)}
                        <ui5-option value={code} selected={bankCurrency === code}>{code}</ui5-option>
                      {/each}
                    </ui5-select>
                  </div>

                  <div class="field full">
                    <ui5-label for="ba-label" required show-colon>{st.fields.bankLabel}</ui5-label>
                    <ui5-input
                      id="ba-label"
                      value={bankLabel}
                      placeholder="Ardshinbank EUR (SWIFT)"
                      required
                      oninput={(e) => (bankLabel = e.currentTarget.value)}
                    ></ui5-input>
                  </div>
                </div>

                <div class="preset-bar">
                  <span class="muted">{st.presets}:</span>
                  <ui5-button design="Transparent" {@attach click(() => applyBankPreset('sepa'))}>
                    SEPA / IBAN
                  </ui5-button>
                  <ui5-button design="Transparent" {@attach click(() => applyBankPreset('swift'))}>
                    SWIFT + Intermediary
                  </ui5-button>
                  <ui5-button design="Transparent" icon="add" {@attach click(addBankField)}>
                    {st.addField}
                  </ui5-button>
                </div>

                <div class="kv-list">
                  {#each bankFields as bf (bf.key)}
                    <div class="kv-row">
                      <ui5-input
                        placeholder={st.fieldLabelPlaceholder}
                        value={bf.label}
                        oninput={(e) => (bf.label = e.currentTarget.value)}
                      ></ui5-input>
                      <ui5-input
                        placeholder={st.fieldValuePlaceholder}
                        value={bf.value}
                        oninput={(e) => (bf.value = e.currentTarget.value)}
                      ></ui5-input>
                      <ui5-button
                        design="Transparent"
                        icon="delete"
                        accessible-name={st.removeField}
                        {@attach click(() => removeBankField(bf.key))}
                      ></ui5-button>
                    </div>
                  {/each}
                </div>

                <ui5-checkbox
                  text={st.fields.isDefault}
                  checked={bankIsDefault}
                  onui5-change={(e) => (bankIsDefault = e.currentTarget.checked)}
                ></ui5-checkbox>

                <div class="form-actions">
                  <ui5-button type="Submit" design="Emphasized" icon="save">{st.saveBtn}</ui5-button>
                </div>
              </form>
            {/if}
          </ui5-card>
        </div>

        <div class="col stack">
          <ui5-card>
            <ui5-card-header slot="header" title-text={st.savedSellers}></ui5-card-header>
            <div class="list-body">
              {#if data.sellerProfiles.length === 0}
                <p class="muted">{st.emptySellers}</p>
              {:else}
                {#each data.sellerProfiles as sp (sp.id)}
                  <div class="entity-item">
                    <div class="entity-main">
                      <div class="entity-title">
                        <strong>{sp.label}</strong>
                        {#if sp.isDefault}
                          <ui5-tag design="Set2" color-scheme="8">{st.defaultBadge}</ui5-tag>
                        {/if}
                      </div>
                      <div class="muted">{sp.legalName}</div>
                      {#if sp.taxNo}<div class="muted mono">Tax No: {sp.taxNo}</div>{/if}
                    </div>
                    <div class="entity-actions">
                      <ui5-button design="Transparent" icon="edit" {@attach click(() => editSeller(sp))}></ui5-button>
                      <form method="POST" action="?/deleteSeller" use:enhance class="inline-form">
                        <input type="hidden" name="id" value={sp.id} />
                        <ui5-button type="Submit" design="Transparent" icon="delete"></ui5-button>
                      </form>
                    </div>
                  </div>
                {/each}
              {/if}
            </div>
          </ui5-card>

          <ui5-card>
            <ui5-card-header slot="header" title-text={st.savedBanks}></ui5-card-header>
            <div class="list-body">
              {#if data.bankAccounts.length === 0}
                <p class="muted">{st.emptyBanks}</p>
              {:else}
                {#each data.bankAccounts as ba (ba.id)}
                  <div class="entity-item">
                    <div class="entity-main">
                      <div class="entity-title">
                        <strong>{ba.label}</strong>
                        <ui5-tag design="Set2" color-scheme="6">{ba.currency}</ui5-tag>
                        {#if ba.isDefault}
                          <ui5-tag design="Set2" color-scheme="8">{st.defaultBadge}</ui5-tag>
                        {/if}
                      </div>
                      <div class="muted">{sellerNames.get(ba.sellerProfileId) ?? ''}</div>
                    </div>
                    <div class="entity-actions">
                      <ui5-button design="Transparent" icon="edit" {@attach click(() => editBank(ba))}></ui5-button>
                      <form method="POST" action="?/deleteBank" use:enhance class="inline-form">
                        <input type="hidden" name="id" value={ba.id} />
                        <ui5-button type="Submit" design="Transparent" icon="delete"></ui5-button>
                      </form>
                    </div>
                  </div>
                {/each}
              {/if}
            </div>
          </ui5-card>
        </div>
      </div>
    </ui5-tab>

    <!-- TAB 2: Clients -->
    <ui5-tab text={st.tabs.clients}>
      <div class="split">
        <div class="col">
          <ui5-card>
            <ui5-card-header slot="header" title-text={clientId ? st.editClient : st.addClient}>
              {#if clientId}
                <ui5-button slot="action" design="Transparent" {@attach click(resetClientForm)}>
                  {st.newBtn}
                </ui5-button>
              {/if}
            </ui5-card-header>

            <form
              class="form-body"
              method="POST"
              action="?/saveClient"
              use:enhance={() => async ({ update, result }) => {
                await update({ reset: false });
                if (result.type === 'success') {
                  resetClientForm();
                  showToast(st.messages.clientSaved);
                }
              }}
            >
              <input type="hidden" name="id" value={clientId} />
              <input type="hidden" name="name" value={clientName} />
              <input type="hidden" name="address" value={clientAddress} />
              <input type="hidden" name="phone" value={clientPhone} />
              <input type="hidden" name="email" value={clientEmail} />
              <input type="hidden" name="taxNo" value={clientTaxNo} />
              <input type="hidden" name="defaultCurrency" value={clientCurrency} />
              <input type="hidden" name="defaultRate" value={clientRate} />
              <input type="hidden" name="defaultUnit" value={clientUnit} />
              <input type="hidden" name="defaultDescription" value={clientDescription} />
              <input type="hidden" name="defaultSellerProfileId" value={clientSellerId} />
              <input type="hidden" name="defaultBankAccountId" value={clientBankId} />
              <input type="hidden" name="defaultTemplateId" value={clientTemplateId} />
              <input type="hidden" name="notes" value={clientNotes} />

              <div class="grid-2">
                <div class="field full">
                  <ui5-label for="cl-name" required show-colon>{st.fields.clientName}</ui5-label>
                  <ui5-input
                    id="cl-name"
                    value={clientName}
                    required
                    oninput={(e) => (clientName = e.currentTarget.value)}
                  ></ui5-input>
                </div>

                <div class="field full">
                  <ui5-label for="cl-addr" show-colon>{st.fields.address}</ui5-label>
                  <ui5-textarea
                    id="cl-addr"
                    rows="2"
                    value={clientAddress}
                    oninput={(e) => (clientAddress = e.currentTarget.value)}
                  ></ui5-textarea>
                </div>

                <div class="field">
                  <ui5-label for="cl-phone" show-colon>{st.fields.phone}</ui5-label>
                  <ui5-input
                    id="cl-phone"
                    value={clientPhone}
                    oninput={(e) => (clientPhone = e.currentTarget.value)}
                  ></ui5-input>
                </div>

                <div class="field">
                  <ui5-label for="cl-email" show-colon>{st.fields.email}</ui5-label>
                  <ui5-input
                    id="cl-email"
                    type="Email"
                    value={clientEmail}
                    oninput={(e) => (clientEmail = e.currentTarget.value)}
                  ></ui5-input>
                </div>

                <div class="field">
                  <ui5-label for="cl-tax" show-colon>{st.fields.taxNo}</ui5-label>
                  <ui5-input
                    id="cl-tax"
                    value={clientTaxNo}
                    oninput={(e) => (clientTaxNo = e.currentTarget.value)}
                  ></ui5-input>
                </div>

                <div class="field">
                  <ui5-label for="cl-cur" show-colon>{st.fields.currency}</ui5-label>
                  <ui5-select
                    id="cl-cur"
                    onui5-change={(e) => (clientCurrency = e.detail.selectedOption.value)}
                  >
                    {#each CURRENCY_CODES as code (code)}
                      <ui5-option value={code} selected={clientCurrency === code}>{code}</ui5-option>
                    {/each}
                  </ui5-select>
                </div>

                <div class="field">
                  <ui5-label for="cl-rate" show-colon>{st.fields.defaultRate}</ui5-label>
                  <ui5-input
                    id="cl-rate"
                    type="Number"
                    value={clientRate}
                    oninput={(e) => (clientRate = e.currentTarget.value)}
                  ></ui5-input>
                </div>

                <div class="field">
                  <ui5-label for="cl-unit" show-colon>{st.fields.defaultUnit}</ui5-label>
                  <ui5-input
                    id="cl-unit"
                    value={clientUnit}
                    oninput={(e) => (clientUnit = e.currentTarget.value)}
                  ></ui5-input>
                </div>

                <div class="field full">
                  <ui5-label for="cl-desc" show-colon>{st.fields.defaultDescription}</ui5-label>
                  <ui5-input
                    id="cl-desc"
                    value={clientDescription}
                    oninput={(e) => (clientDescription = e.currentTarget.value)}
                  ></ui5-input>
                </div>

                <div class="field">
                  <ui5-label for="cl-seller" show-colon>{st.fields.defaultSeller}</ui5-label>
                  <ui5-select
                    id="cl-seller"
                    onui5-change={(e) => {
                      clientSellerId = e.detail.selectedOption.value;
                      clientBankId = '';
                    }}
                  >
                    <ui5-option value="" selected={!clientSellerId}>—</ui5-option>
                    {#each data.sellerProfiles as sp (sp.id)}
                      <ui5-option value={sp.id} selected={clientSellerId === sp.id}>{sp.label}</ui5-option>
                    {/each}
                  </ui5-select>
                </div>

                <div class="field">
                  <ui5-label for="cl-bank" show-colon>{st.fields.defaultBank}</ui5-label>
                  <ui5-select
                    id="cl-bank"
                    onui5-change={(e) => (clientBankId = e.detail.selectedOption.value)}
                  >
                    <ui5-option value="" selected={!clientBankId}>—</ui5-option>
                    {#each clientSellerBanks as ba (ba.id)}
                      <ui5-option value={ba.id} selected={clientBankId === ba.id}>{ba.label}</ui5-option>
                    {/each}
                  </ui5-select>
                </div>

                <div class="field full">
                  <ui5-label for="cl-tpl" show-colon>{st.fields.defaultTemplate}</ui5-label>
                  <ui5-select
                    id="cl-tpl"
                    onui5-change={(e) => (clientTemplateId = e.detail.selectedOption.value)}
                  >
                    {#each INVOICE_TEMPLATES as tpl (tpl.id)}
                      <ui5-option value={tpl.id} selected={clientTemplateId === tpl.id}>{tpl.name}</ui5-option>
                    {/each}
                  </ui5-select>
                </div>
              </div>

              <div class="form-actions">
                <ui5-button type="Submit" design="Emphasized" icon="save">{st.saveBtn}</ui5-button>
              </div>
            </form>
          </ui5-card>
        </div>

        <div class="col">
          <ui5-card>
            <ui5-card-header slot="header" title-text={st.savedClients}></ui5-card-header>
            <div class="list-body">
              {#if data.clients.length === 0}
                <p class="muted">{st.emptyClients}</p>
              {:else}
                {#each data.clients as cl (cl.id)}
                  <div class="entity-item">
                    <div class="entity-main">
                      <div class="entity-title"><strong>{cl.name}</strong></div>
                      {#if cl.email}<div class="muted">{cl.email}</div>{/if}
                      {#if cl.defaultRateCents}
                        <div class="muted mono">
                          {centsToInput(cl.defaultRateCents)} {cl.defaultCurrency} / {cl.defaultUnit}
                        </div>
                      {/if}
                    </div>
                    <div class="entity-actions">
                      <ui5-button design="Transparent" icon="edit" {@attach click(() => editClient(cl))}></ui5-button>
                      <form method="POST" action="?/deleteClient" use:enhance class="inline-form">
                        <input type="hidden" name="id" value={cl.id} />
                        <ui5-button type="Submit" design="Transparent" icon="delete"></ui5-button>
                      </form>
                    </div>
                  </div>
                {/each}
              {/if}
            </div>
          </ui5-card>
        </div>
      </div>
    </ui5-tab>
  </ui5-tabcontainer>
</div>

<style>
  .stack {
    display: flex;
    flex-direction: column;
    gap: 1.25rem;
  }

  .fiori-tabs::part(content) {
    padding: 0;
  }

  .fiori-tabs::part(tabstrip) {
    box-shadow: inset 0 -1px 0 var(--sapGroup_TitleBorderColor);
  }

  .split {
    display: grid;
    grid-template-columns: minmax(0, 1.3fr) minmax(0, 1fr);
    gap: 1.25rem;
    align-items: start;
    padding-top: 1rem;
  }

  @media (max-width: 960px) {
    .split {
      grid-template-columns: 1fr;
    }
  }

  .col {
    min-width: 0;
  }

  .form-body {
    padding: 0 1rem 1rem;
    display: flex;
    flex-direction: column;
    gap: 0.875rem;
  }

  .grid-2 {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 0.75rem;
  }

  @media (max-width: 600px) {
    .grid-2 {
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
  .field ui5-textarea {
    width: 100%;
  }

  .logo-row {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 0.75rem;
  }

  .logo-preview {
    max-height: 2.5rem;
    border-radius: 0.375rem;
    border: 1px solid var(--sapGroup_TitleBorderColor);
  }

  .err-text {
    color: var(--sapNegativeTextColor);
    font-size: var(--sapFontSmallSize);
  }

  .preset-bar {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 0.375rem;
  }

  .kv-list {
    display: flex;
    flex-direction: column;
    gap: 0.5rem;
  }

  .kv-row {
    display: grid;
    grid-template-columns: minmax(0, 0.9fr) minmax(0, 1.3fr) auto;
    gap: 0.5rem;
    align-items: center;
  }

  .kv-row ui5-input {
    width: 100%;
  }

  .form-actions {
    display: flex;
    justify-content: flex-end;
    padding-top: 0.25rem;
  }

  .list-body {
    padding: 0 1rem 1rem;
    display: flex;
    flex-direction: column;
    gap: 0.625rem;
  }

  .entity-item {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.75rem;
    padding: 0.75rem;
    border: 1px solid var(--sapGroup_TitleBorderColor);
    border-radius: 0.5rem;
  }

  .entity-main {
    min-width: 0;
    display: flex;
    flex-direction: column;
    gap: 0.15rem;
  }

  .entity-title {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 0.5rem;
  }

  .entity-actions {
    display: flex;
    align-items: center;
    gap: 0.125rem;
  }

  .inline-form {
    display: inline-flex;
    margin: 0;
  }

  .muted {
    color: var(--sapContent_LabelColor);
    font-size: var(--sapFontSmallSize);
  }

  .mono {
    font-variant-numeric: tabular-nums;
  }
</style>
