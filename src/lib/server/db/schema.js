import { index, integer, sqliteTable, text, uniqueIndex } from 'drizzle-orm/sqlite-core';

// ---------------------------------------------------------------------------
// Better Auth tables (SQLite / Drizzle adapter)
// ---------------------------------------------------------------------------

export const user = sqliteTable('user', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  email: text('email').notNull().unique(),
  emailVerified: integer('email_verified', { mode: 'boolean' }).notNull().default(false),
  image: text('image'),
  createdAt: integer('created_at', { mode: 'timestamp_ms' }).notNull(),
  updatedAt: integer('updated_at', { mode: 'timestamp_ms' }).notNull()
});

export const session = sqliteTable(
  'session',
  {
    id: text('id').primaryKey(),
    expiresAt: integer('expires_at', { mode: 'timestamp_ms' }).notNull(),
    token: text('token').notNull().unique(),
    createdAt: integer('created_at', { mode: 'timestamp_ms' }).notNull(),
    updatedAt: integer('updated_at', { mode: 'timestamp_ms' }).notNull(),
    ipAddress: text('ip_address'),
    userAgent: text('user_agent'),
    userId: text('user_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' })
  },
  (table) => [index('session_user_id_idx').on(table.userId)]
);

export const account = sqliteTable(
  'account',
  {
    id: text('id').primaryKey(),
    accountId: text('account_id').notNull(),
    providerId: text('provider_id').notNull(),
    userId: text('user_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    accessToken: text('access_token'),
    refreshToken: text('refresh_token'),
    idToken: text('id_token'),
    accessTokenExpiresAt: integer('access_token_expires_at', { mode: 'timestamp_ms' }),
    refreshTokenExpiresAt: integer('refresh_token_expires_at', { mode: 'timestamp_ms' }),
    scope: text('scope'),
    password: text('password'),
    createdAt: integer('created_at', { mode: 'timestamp_ms' }).notNull(),
    updatedAt: integer('updated_at', { mode: 'timestamp_ms' }).notNull()
  },
  (table) => [index('account_user_id_idx').on(table.userId)]
);

export const verification = sqliteTable(
  'verification',
  {
    id: text('id').primaryKey(),
    identifier: text('identifier').notNull(),
    value: text('value').notNull(),
    expiresAt: integer('expires_at', { mode: 'timestamp_ms' }).notNull(),
    createdAt: integer('created_at', { mode: 'timestamp_ms' }),
    updatedAt: integer('updated_at', { mode: 'timestamp_ms' })
  },
  (table) => [index('verification_identifier_idx').on(table.identifier)]
);

// ---------------------------------------------------------------------------
// Invoice domain tables (strictly multi-tenant via user_id)
// ---------------------------------------------------------------------------

export const sellerProfiles = sqliteTable(
  'seller_profiles',
  {
    id: text('id').primaryKey(),
    userId: text('user_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    label: text('label').notNull(),
    legalName: text('legal_name').notNull(),
    address: text('address').notNull().default(''),
    phone: text('phone').notNull().default(''),
    email: text('email').notNull().default(''),
    taxNo: text('tax_no').notNull().default(''),
    regNo: text('reg_no').notNull().default(''),
    logoDataUrl: text('logo_data_url'),
    isDefault: integer('is_default', { mode: 'boolean' }).notNull().default(false),
    createdAt: integer('created_at').notNull(),
    updatedAt: integer('updated_at').notNull()
  },
  (table) => [index('seller_profiles_user_idx').on(table.userId)]
);

export const bankAccounts = sqliteTable(
  'bank_accounts',
  {
    id: text('id').primaryKey(),
    userId: text('user_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    sellerProfileId: text('seller_profile_id')
      .notNull()
      .references(() => sellerProfiles.id, { onDelete: 'cascade' }),
    label: text('label').notNull(),
    currency: text('currency').notNull().default('EUR'),
    fieldsJson: text('fields_json').notNull().default('[]'),
    isDefault: integer('is_default', { mode: 'boolean' }).notNull().default(false),
    createdAt: integer('created_at').notNull(),
    updatedAt: integer('updated_at').notNull()
  },
  (table) => [
    index('bank_accounts_user_idx').on(table.userId),
    index('bank_accounts_seller_idx').on(table.sellerProfileId)
  ]
);

export const clients = sqliteTable(
  'clients',
  {
    id: text('id').primaryKey(),
    userId: text('user_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    address: text('address').notNull().default(''),
    phone: text('phone').notNull().default(''),
    email: text('email').notNull().default(''),
    taxNo: text('tax_no').notNull().default(''),
    defaultCurrency: text('default_currency').notNull().default('EUR'),
    defaultRateCents: integer('default_rate_cents').notNull().default(0),
    defaultUnit: text('default_unit').notNull().default('Hours'),
    defaultDescription: text('default_description').notNull().default(''),
    defaultSellerProfileId: text('default_seller_profile_id').references(() => sellerProfiles.id, {
      onDelete: 'set null'
    }),
    defaultBankAccountId: text('default_bank_account_id').references(() => bankAccounts.id, {
      onDelete: 'set null'
    }),
    defaultTemplateId: text('default_template_id').notNull().default('classic-modern'),
    notes: text('notes').notNull().default(''),
    createdAt: integer('created_at').notNull(),
    updatedAt: integer('updated_at').notNull()
  },
  (table) => [index('clients_user_idx').on(table.userId)]
);

export const invoices = sqliteTable(
  'invoices',
  {
    id: text('id').primaryKey(),
    userId: text('user_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    sellerProfileId: text('seller_profile_id').references(() => sellerProfiles.id, {
      onDelete: 'set null'
    }),
    clientId: text('client_id').references(() => clients.id, { onDelete: 'set null' }),
    bankAccountId: text('bank_account_id').references(() => bankAccounts.id, {
      onDelete: 'set null'
    }),
    number: text('number').notNull(),
    issueDate: text('issue_date').notNull(),
    dueDate: text('due_date'),
    status: text('status').notNull().default('draft'),
    currency: text('currency').notNull().default('EUR'),
    templateId: text('template_id').notNull().default('classic-modern'),
    totalCents: integer('total_cents').notNull().default(0),
    snapshotJson: text('snapshot_json').notNull(),
    createdAt: integer('created_at').notNull(),
    updatedAt: integer('updated_at').notNull()
  },
  (table) => [
    index('invoices_user_date_idx').on(table.userId, table.issueDate),
    uniqueIndex('invoices_user_number_idx').on(table.userId, table.number)
  ]
);

export const schema = {
  user,
  session,
  account,
  verification,
  sellerProfiles,
  bankAccounts,
  clients,
  invoices
};
