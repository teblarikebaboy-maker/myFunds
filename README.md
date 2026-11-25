# React + TypeScript + Vite

## Windows Desktop Installer

Install dependencies with `npm install`, then run `npm run build:installer` to create the Windows NSIS installer. The installer and unpacked desktop app are written to `release/`.

The installer creates Start Menu and desktop shortcuts and allows choosing the installation directory.

## Development

This template provides a minimal setup to get React working in Vite with HMR and some Oxlint rules.

Currently, two official plugins are available:

- [@vitejs/plugin-react](https://github.com/vitejs/vite-plugin-react/blob/main/packages/plugin-react) uses [Oxc](https://oxc.rs)
- [@vitejs/plugin-react-swc](https://github.com/vitejs/vite-plugin-react/blob/main/packages/plugin-react-swc) uses [SWC](https://swc.rs/)

## React Compiler

The React Compiler is not enabled on this template because of its impact on dev & build performances. To add it, see [this documentation](https://react.dev/learn/react-compiler/installation).

## Supabase setup

1. In the Supabase Dashboard, open **SQL Editor** and run `supabase/migrations/20261125180000_initial.sql`.
2. Copy `.env.example` to `.env.local` and set `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` from the project's API settings. The publishable key or legacy anon key is safe for browser use; never put the service-role key in the app.
3. In **Authentication → Users**, create the first administrator user. The SQL trigger creates its profile. In SQL Editor, promote that account to admin by running the commented `update public.profiles ...` statement at the end of the migration, replacing the example email.
4. Keep public sign-ups disabled. New member accounts are created through admin invitations.
5. Deploy `supabase/functions/manage-member` with the Supabase CLI (`supabase functions deploy manage-member --project-ref YOUR_PROJECT_REF`). Set `INVITE_REDIRECT_URL` to your app URL with `?invite=1` (`supabase secrets set INVITE_REDIRECT_URL="https://your-app.example/?invite=1" --project-ref YOUR_PROJECT_REF`) and add that URL to Supabase Auth's allowed redirect URLs. Supabase provides the function's service-role secret at runtime; do not add it to `.env.local`.
6. Sign in as the admin. When prompted, select the existing `.xlsx` workbook to import its shared financial records to Supabase. The workbook is read once and is not used for ongoing sync. After import, use **Invite existing members** to send Supabase invitations. Account passwords cannot be transferred from the workbook; members must set new Supabase passwords.

For production invitations, configure a custom SMTP provider in Supabase Auth. Deployments must also provide the two `VITE_SUPABASE_*` variables at build time.

## Expanding the Oxlint configuration

If you are developing a production application, we recommend enabling type-aware lint rules by installing `oxlint-tsgolint` and editing `.oxlintrc.json`:

```json
{
  "$schema": "./node_modules/oxlint/configuration_schema.json",
  "plugins": ["react", "typescript", "oxc"],
  "options": {
    "typeAware": true
  },
  "rules": {
    "react/rules-of-hooks": "error",
    "react/only-export-components": ["warn", { "allowConstantExport": true }]
  }
}
```

See the [Oxlint rules documentation](https://oxc.rs/docs/guide/usage/linter/rules) for the full list of rules and categories.
