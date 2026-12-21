import { redirect } from '@sveltejs/kit';
import { getAllowedEmails, getEnabledProviders, isEmailAuthEnabled } from '#lib/server/auth.js';

/**
 * Validate redirect target so open redirects are impossible.
 * @param {string | null} raw
 * @returns {string}
 */
function safeNext(raw) {
  if (!raw || !raw.startsWith('/') || raw.startsWith('//') || raw.startsWith('/\\')) return '/invoices';
  return raw;
}

export const load = ({ locals, url }) => {
  const next = safeNext(url.searchParams.get('next'));
  if (locals.user) {
    redirect(303, next);
  }
  return {
    next,
    enabledProviders: getEnabledProviders(),
    emailAuthEnabled: isEmailAuthEnabled(),
    inviteOnly: getAllowedEmails().length > 0
  };
};
