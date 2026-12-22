# supabase

Migrations, functions, seed. Rules: `docs/architecture/monorepo.md`.

## Migrations

| File                          | What it does                                      | Live project |
| ----------------------------- | ------------------------------------------------- | ------------ |
| `20261222000000_init.sql`     | Tables, row level security, device functions      | Applied      |
| `20261223000000_sessions.sql` | List and end sessions; ended sessions lose access | Not applied  |

Apply the second one before deploying a website that has the account page from Phase 2. To apply:

```bash
npx supabase link --project-ref <project-ref>
npx supabase db push
```

Then run `tests/database/live-rls-check.sql` in the SQL editor. It rolls back its own test data.

For a local stack instead: `npx supabase start`, then `npx supabase migration up`.
