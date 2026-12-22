# supabase

Migrations, functions, seed. Rules: `docs/architecture/monorepo.md`.

## Migrations

`migrations/20261222000000_init.sql` is the first migration. It has not been applied to any Supabase project yet.

To apply it later, once a Supabase project exists:

```bash
npx supabase link --project-ref <project-ref>
npx supabase db push
```

For a local stack instead: `npx supabase start`, then `npx supabase migration up`.

Warning: the block after `-- SUPABASE ONLY` in the migration is untested. It has never run on a real Supabase stack, so test it there before relying on it.
