# RouteHQ development preview

This branch is used for the private Vercel development preview.

- Production remains on the `main` branch and GitHub Pages.
- Preview deployments use Vercel's Preview environment variables scoped to `preview/development`.
- The preview currently shares the existing RouteHQ Supabase project with production.
- Keep test data inside clearly designated test agencies. Do not use another agency's records for testing.
- Treat schema changes and Supabase migrations as production changes because both app versions share the same database.
- Do not merge this branch into `main` without explicit review and approval.
