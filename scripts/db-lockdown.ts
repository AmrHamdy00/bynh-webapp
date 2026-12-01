/**
 * Database lockdown, run after every migration (npm run db:migrate, scripts/vercel-build.sh). Idempotent.
 *
 * The app is the only client of this database. It connects as the role that owns the tables, so Row Level Security
 * doesn't apply to it (no FORCE). Every other role is shut out:
 *  - RLS is enabled on every table with no policies, so any role that isn't the owner reads and writes nothing;
 *  - table, sequence and function grants are revoked from PUBLIC and, on Supabase, from `anon` and `authenticated`
 *    (the roles behind Supabase's public Data API / GraphQL at https://<project>.supabase.co/rest/v1/…), now and for
 *    tables created later.
 * It refuses to run if the connecting role doesn't own a table, so it can never lock the app out of its own data.
 */
import postgres from 'postgres';
import { dbUrl, isPooled } from '../lib/db/url';

const SCHEMAS = ['public', 'drizzle'];

async function main() {
  const url = dbUrl(true);
  const sql = postgres(url, { max: 1, prepare: !isPooled(url), onnotice: () => {} });
  try {
    const [{ me, bypass }] = await sql`select current_user as me, rolbypassrls as bypass from pg_roles where rolname = current_user`;
    const tables = await sql<{ schema: string; name: string; owner: string; rls: boolean; forced: boolean }[]>`
      select n.nspname as schema, c.relname as name, pg_get_userbyid(c.relowner) as owner,
             c.relrowsecurity as rls, c.relforcerowsecurity as forced
      from pg_class c join pg_namespace n on n.oid = c.relnamespace
      where c.relkind in ('r', 'p') and n.nspname = any(${SCHEMAS})`;
    const notMine = tables.filter((t) => t.owner !== me);
    if (notMine.length && !bypass) {
      throw new Error(`refusing: ${me} doesn't own ${notMine.map((t) => `${t.schema}.${t.name}`).join(', ')} — RLS would lock the app out`);
    }
    const forced = tables.filter((t) => t.forced);
    if (forced.length) throw new Error(`FORCE ROW LEVEL SECURITY is on for ${forced.map((t) => t.name).join(', ')} — the app would see nothing`);

    let enabled = 0;
    for (const t of tables) {
      if (t.rls) continue;
      await sql.unsafe(`alter table "${t.schema}"."${t.name}" enable row level security`);
      enabled++;
    }

    const roles = (await sql<{ r: string }[]>`select rolname as r from pg_roles where rolname in ('anon', 'authenticated')`).map((x) => x.r);
    const who = ['public', ...roles.map((r) => `"${r}"`)].join(', ');
    for (const s of SCHEMAS) {
      const [{ exists }] = await sql`select exists(select 1 from pg_namespace where nspname = ${s}) as exists`;
      if (!exists) continue;
      await sql.unsafe(`revoke all on all tables in schema "${s}" from ${who}`);
      await sql.unsafe(`revoke all on all sequences in schema "${s}" from ${who}`);
      await sql.unsafe(`revoke all on all functions in schema "${s}" from ${who}`);
      // and for whatever this role creates there later
      await sql.unsafe(`alter default privileges in schema "${s}" revoke all on tables from ${who}`);
      await sql.unsafe(`alter default privileges in schema "${s}" revoke all on sequences from ${who}`);
      await sql.unsafe(`alter default privileges in schema "${s}" revoke all on functions from ${who}`);
    }

    // verify: every table has RLS, and no outside role keeps a privilege on any of them
    const left = await sql`
      select n.nspname || '.' || c.relname as t from pg_class c join pg_namespace n on n.oid = c.relnamespace
      where c.relkind in ('r', 'p') and n.nspname = any(${SCHEMAS}) and not c.relrowsecurity`;
    const grants = roles.length
      ? await sql`select distinct grantee, table_schema || '.' || table_name as t from information_schema.role_table_grants
                  where table_schema = any(${SCHEMAS}) and grantee = any(${[...roles, 'PUBLIC']})`
      : [];
    if (left.length || grants.length) throw new Error(`lockdown incomplete: ${JSON.stringify({ noRls: left, grants })}`);
    console.log(`db-lockdown: ${tables.length} tables, RLS on all (${enabled} newly enabled), no grants to ${['PUBLIC', ...roles].join('/')}; app role ${me} owns them`);
  } finally {
    await sql.end();
  }
}

main().catch((e) => { console.error('db-lockdown failed:', e.message); process.exit(1); });
