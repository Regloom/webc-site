import { betterAuth } from 'better-auth';
import { APIError } from 'better-auth/api';
import { drizzleAdapter } from 'better-auth/adapters/drizzle';
import { sveltekitCookies } from 'better-auth/svelte-kit';
import { dev } from '$app/env';
import { getRequestEvent } from '$app/server';
import { getSyncDb, schema } from './db/index.js';

/** @param {string} key */
const readEnv = (key) => process.env[key] || '';

/**
 * Parse comma-separated ALLOWED_EMAILS env var.
 * Empty array means open registration (public mode).
 * @returns {string[]}
 */
export function getAllowedEmails() {
  return readEnv('ALLOWED_EMAILS')
    .split(',')
    .map((email) => email.trim().toLowerCase())
    .filter(Boolean);
}

/**
 * Email + password auth is disabled by default (OAuth-only).
 * Set ENABLE_EMAIL_AUTH=true to re-enable it.
 */
export function isEmailAuthEnabled() {
  return readEnv('ENABLE_EMAIL_AUTH').toLowerCase() === 'true';
}

/**
 * Return configured OAuth providers so the login UI only renders active buttons.
 * @returns {Array<'google' | 'github' | 'linkedin' | 'apple'>}
 */
export function getEnabledProviders() {
  /** @type {Array<'google' | 'github' | 'linkedin' | 'apple'>} */
  const list = [];
  if (readEnv('AUTH_GOOGLE_ID') && readEnv('AUTH_GOOGLE_SECRET')) list.push('google');
  if (readEnv('AUTH_GITHUB_ID') && readEnv('AUTH_GITHUB_SECRET')) list.push('github');
  if (readEnv('AUTH_LINKEDIN_ID') && readEnv('AUTH_LINKEDIN_SECRET')) list.push('linkedin');
  if (readEnv('AUTH_APPLE_ID') && readEnv('AUTH_APPLE_SECRET')) list.push('apple');
  return list;
}

/** @type {ReturnType<typeof betterAuth> | null} */
let authInstance = null;

/**
 * Lazily instantiate Better Auth at runtime (never during Vite build).
 */
export function getAuth() {
  if (authInstance) return authInstance;

  /** @type {Record<string, { clientId: string, clientSecret: string }>} */
  const socialProviders = {};
  if (readEnv('AUTH_GOOGLE_ID') && readEnv('AUTH_GOOGLE_SECRET')) {
    socialProviders.google = {
      clientId: readEnv('AUTH_GOOGLE_ID'),
      clientSecret: readEnv('AUTH_GOOGLE_SECRET')
    };
  }
  if (readEnv('AUTH_GITHUB_ID') && readEnv('AUTH_GITHUB_SECRET')) {
    socialProviders.github = {
      clientId: readEnv('AUTH_GITHUB_ID'),
      clientSecret: readEnv('AUTH_GITHUB_SECRET')
    };
  }
  if (readEnv('AUTH_LINKEDIN_ID') && readEnv('AUTH_LINKEDIN_SECRET')) {
    socialProviders.linkedin = {
      clientId: readEnv('AUTH_LINKEDIN_ID'),
      clientSecret: readEnv('AUTH_LINKEDIN_SECRET')
    };
  }
  if (readEnv('AUTH_APPLE_ID') && readEnv('AUTH_APPLE_SECRET')) {
    socialProviders.apple = {
      clientId: readEnv('AUTH_APPLE_ID'),
      clientSecret: readEnv('AUTH_APPLE_SECRET')
    };
  }

  const baseURL =
    readEnv('BETTER_AUTH_URL') ||
    readEnv('ORIGIN') ||
    (dev ? 'http://localhost:5173' : undefined);
  const secret =
    readEnv('BETTER_AUTH_SECRET') ||
    (dev ? 'dev-only-better-auth-secret-please-set-env-var' : undefined);

  authInstance = betterAuth({
    appName: 'toegor.app',
    baseURL,
    secret,
    database: drizzleAdapter(getSyncDb(), {
      provider: 'sqlite',
      schema
    }),
    emailAndPassword: {
      enabled: isEmailAuthEnabled(),
      minPasswordLength: 8
    },
    socialProviders,
    account: {
      accountLinking: {
        enabled: true,
        trustedProviders: ['google', 'github', 'linkedin', 'apple']
      }
    },
    databaseHooks: {
      user: {
        create: {
          before: async (newUser) => {
            const allowed = getAllowedEmails();
            if (allowed.length === 0) return;
            const email = String(newUser.email ?? '').trim().toLowerCase();
            if (!allowed.includes(email)) {
              throw new APIError('FORBIDDEN', {
                message: 'Registration is currently invite-only.'
              });
            }
          }
        }
      }
    },
    plugins: [sveltekitCookies(getRequestEvent)]
  });

  return authInstance;
}
