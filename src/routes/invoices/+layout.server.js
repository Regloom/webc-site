import { redirect } from '@sveltejs/kit';

export const load = ({ locals, url }) => {
  if (!locals.user) {
    redirect(303, `/login?next=${encodeURIComponent(url.pathname + url.search)}`);
  }
  return {
    user: {
      id: locals.user.id,
      name: locals.user.name,
      email: locals.user.email
    }
  };
};
