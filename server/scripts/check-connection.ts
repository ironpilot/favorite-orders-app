// Verifies the PostgreSQL settings from server/.env. Prints the target (no password) and the outcome.
import { Client } from 'pg';
import { describePg, pgSettings } from '../src/config/env';

async function main() {
  const s = pgSettings();
  const missing = ['PG_HOST', 'PG_PORT', 'PG_USER', 'PG_PASS', 'PG_DATABASE', 'PG_SCHEMA'].filter((k) => !process.env[k]);
  if (missing.length) console.warn(`Not set (defaults used): ${missing.join(', ')}`);
  console.log(`Connecting to ${describePg(s)}`);
  const client = new Client({ host: s.host, port: s.port, user: s.username, password: s.password, database: s.database });
  await client.connect();
  const { rows } = await client.query('select version() as version, current_user as usr');
  console.log(`Connected as ${rows[0].usr}: ${rows[0].version}`);
  const schema = await client.query(
    'select pg_get_userbyid(nspowner) as owner from pg_namespace where nspname = $1', [s.schema],
  );
  const db = (await client.query(
    `select pg_get_userbyid(d.datdba) as owner, has_database_privilege(current_database(), 'CREATE') as can_create_schema
       from pg_database d where d.datname = current_database()`,
  )).rows[0];
  console.log(`Database owner: ${db.owner}; ${s.username} can create schemas: ${db.can_create_schema}`);
  if (schema.rowCount) {
    const priv = (await client.query(
      `select has_schema_privilege($1, 'USAGE') as usage, has_schema_privilege($1, 'CREATE') as can_create`, [s.schema],
    )).rows[0];
    console.log(`Schema "${s.schema}" exists (owner: ${schema.rows[0].owner}; usage: ${priv.usage}, create tables: ${priv.can_create})`);
    if (!priv.usage || !priv.can_create) process.exitCode = 2;
  } else {
    console.log(`Schema "${s.schema}" does not exist yet${db.can_create_schema ? ' (it will be created on start)' : ''}`);
    if (!db.can_create_schema) {
      console.log(`To fix, as a superuser run: create schema "${s.schema}" authorization "${s.username}";`);
      process.exitCode = 2;
    }
  }
  await client.end();
}

main().catch((e) => {
  console.error(`Connection failed: ${e.code ?? ''} ${e.message}`);
  process.exit(1);
});
