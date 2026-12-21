export const load = ({ locals }) => ({
  lang: locals.lang,
  theme: locals.theme,
  user: locals.user
    ? {
        id: locals.user.id,
        name: locals.user.name,
        email: locals.user.email,
        image: locals.user.image ?? null
      }
    : null
});
