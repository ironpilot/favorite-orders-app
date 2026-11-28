// One-time copy of the old SQLite database (DATABASE_PATH, default data/app.db) into PostgreSQL.
//
//   npm run migrate:sqlite -- [--sqlite path/to/app.db] [--dry-run] [--force]
//
// The PostgreSQL schema is created/migrated first. All rows are copied in one transaction, so a
// failure leaves PostgreSQL unchanged. The administrator seed data in PostgreSQL is replaced by the
// SQLite copy (which already contains it). Refuses to run when PostgreSQL already has users unless
// --force is given (which replaces all existing PostgreSQL data). The SQLite file is opened read-only.
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { describePg, loadEnv, pgSettings } from '../src/config/env';
import { openDataSource } from '../src/database/data-source';

type Kind = 'text' | 'int' | 'bool' | 'ts';
type Table = { name: string; columns: Record<string, Kind> };

// Parents before children so foreign keys are satisfied while inserting.
const TABLES: Table[] = [
  { name: 'users', columns: { id: 'text', email: 'text', phone: 'text', display_name: 'text', password_hash: 'text', email_verified_at: 'ts', created_at: 'ts', updated_at: 'ts' } },
  { name: 'sessions', columns: { token: 'text', user_id: 'text', created_at: 'ts', expires_at: 'int' } },
  { name: 'refresh_tokens', columns: { token_hash: 'text', user_id: 'text', session_token: 'text', expires_at: 'int', revoked: 'bool', rotated: 'bool' } },
  { name: 'email_changes', columns: { id: 'text', user_id: 'text', new_email: 'text', code_hash: 'text', expires_at: 'int', created_at: 'int', invalidated: 'bool' } },
  { name: 'email_verifications', columns: { id: 'text', user_id: 'text', code_hash: 'text', expires_at: 'int', created_at: 'int', invalidated: 'bool' } },
  { name: 'password_resets', columns: { token_hash: 'text', user_id: 'text', expires_at: 'int', used: 'bool' } },
  { name: 'restaurants', columns: { id: 'text', owner_id: 'text', name: 'text', created_at: 'ts', updated_at: 'ts' } },
  { name: 'orders', columns: { id: 'text', owner_id: 'text', restaurant_id: 'text', title: 'text', notes: 'text', is_default: 'bool', created_at: 'ts', updated_at: 'ts' } },
  { name: 'order_items', columns: { id: 'text', order_id: 'text', position: 'int', name: 'text', quantity: 'int' } },
  { name: 'order_item_customizations', columns: { id: 'text', item_id: 'text', position: 'int', kind: 'text', ingredient: 'text', instead_of: 'text' } },
  { name: 'friendships', columns: { id: 'text', requester_id: 'text', addressee_id: 'text', status: 'text', created_at: 'ts', updated_at: 'ts' } },
  { name: 'share_links', columns: { id: 'text', order_id: 'text', owner_id: 'text', token_hash: 'text', expires_at: 'int', disabled: 'bool', created_at: 'ts' } },
  { name: 'order_shares', columns: { id: 'text', order_id: 'text', shared_by: 'text', shared_with: 'text', created_at: 'ts', link_id: 'text' } },
  { name: 'share_link_opens', columns: { link_id: 'text', user_id: 'text', opened_at: 'ts', revoked: 'bool' } },
  { name: 'toppings', columns: { id: 'text', name: 'text' } },
];

// Foreign keys checked before copying, so problems are reported per table instead of as one failed insert.
const FOREIGN_KEYS: [string, string, string][] = [
  ['sessions', 'user_id', 'users'], ['refresh_tokens', 'user_id', 'users'], ['email_changes', 'user_id', 'users'],
  ['email_verifications', 'user_id', 'users'], ['password_resets', 'user_id', 'users'], ['restaurants', 'owner_id', 'users'],
  ['orders', 'owner_id', 'users'], ['orders', 'restaurant_id', 'restaurants'], ['order_items', 'order_id', 'orders'],
  ['order_item_customizations', 'item_id', 'order_items'], ['friendships', 'requester_id', 'users'],
  ['friendships', 'addressee_id', 'users'], ['share_links', 'order_id', 'orders'], ['share_links', 'owner_id', 'users'],
  ['order_shares', 'order_id', 'orders'], ['order_shares', 'shared_by', 'users'], ['order_shares', 'shared_with', 'users'],
  ['share_link_opens', 'link_id', 'share_links'], ['share_link_opens', 'user_id', 'users'],
];

const BATCH = 500;

function parseArgs(argv: string[]) {
  const args = { sqlite: '', dryRun: false, force: false };
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--sqlite') args.sqlite = argv[++i] ?? '';
    else if (argv[i] === '--dry-run') args.dryRun = true;
    else if (argv[i] === '--force') args.force = true;
    else throw new Error(`Unknown argument: ${argv[i]}`);
  }
  return args;
}

// SQLite stored ISO strings ('...T...Z'); older rows may use 'YYYY-MM-DD HH:MM:SS' (UTC).
function toTimestamp(v: unknown): string | null {
  if (v === null || v === undefined || v === '') return null;
  const s = String(v);
  if (/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}(:\d{2}(\.\d+)?)?$/.test(s)) return `${s.replace(' ', 'T')}Z`;
  if (Number.isNaN(Date.parse(s))) throw new Error(`Invalid timestamp value: ${s}`);
  return s;
}

function convert(v: unknown, kind: Kind): unknown {
  if (v === null || v === undefined) return null;
  switch (kind) {
    case 'bool': return Number(v) !== 0;
    case 'int': return Math.round(Number(v));
    case 'ts': return toTimestamp(v);
    default: return typeof v === 'string' ? v : String(v);
  }
}

function checkSqliteSchema(db: DatabaseSync) {
  const tables = new Set((db.prepare(`select name from sqlite_master where type = 'table'`).all() as any[]).map((r) => r.name));
  const missing = TABLES.filter((t) => !tables.has(t.name)).map((t) => t.name);
  if (missing.length) {
    throw new Error(`SQLite database is missing tables: ${missing.join(', ')}. Start the previous (SQLite) server once to upgrade it, then retry.`);
  }
  for (const t of TABLES) {
    const cols = new Set((db.prepare(`pragma table_info(${t.name})`).all() as any[]).map((c) => c.name));
    const absent = Object.keys(t.columns).filter((c) => !cols.has(c));
    if (absent.length) {
      throw new Error(`SQLite table ${t.name} is missing columns ${absent.join(', ')} (older schema). Start the previous server once to upgrade it, then retry.`);
    }
    if (t.name === 'orders' && cols.has('items')) {
      throw new Error('SQLite orders still use the legacy items column. Start the previous server once to upgrade it, then retry.');
    }
  }
}

function checkOrphans(db: DatabaseSync): string[] {
  const problems: string[] = [];
  for (const [table, col, parent] of FOREIGN_KEYS) {
    const { n } = db.prepare(
      `select count(*) as n from ${table} c where c.${col} is not null and not exists (select 1 from ${parent} p where p.id = c.${col})`,
    ).get() as any;
    if (n > 0) problems.push(`${table}.${col}: ${n} row(s) reference a missing ${parent} row`);
  }
  return problems;
}

async function main() {
  loadEnv();
  const args = parseArgs(process.argv.slice(2));
  const sqlitePath = resolve(__dirname, '..', '..', args.sqlite || process.env.DATABASE_PATH || 'data/app.db');
  if (!existsSync(sqlitePath)) throw new Error(`SQLite database not found: ${sqlitePath}`);
  console.log(`Source: ${sqlitePath}`);

  const sqlite = new DatabaseSync(sqlitePath, { readOnly: true });
  checkSqliteSchema(sqlite);
  const orphans = checkOrphans(sqlite);
  if (orphans.length) throw new Error(`SQLite data has broken references:\n  ${orphans.join('\n  ')}`);

  const source = new Map<string, any[]>();
  for (const t of TABLES) {
    source.set(t.name, sqlite.prepare(`select ${Object.keys(t.columns).join(', ')} from ${t.name}`).all() as any[]);
  }
  sqlite.close();
  console.table(TABLES.map((t) => ({ table: t.name, rows: source.get(t.name)!.length })));
  if (args.dryRun) {
    console.log('Dry run: nothing was written.');
    return;
  }

  const pg = pgSettings();
  console.log(`Target: ${describePg(pg)}`);
  const ds = await openDataSource(pg);
  try {
    const qr = ds.createQueryRunner();
    await qr.connect();
    await qr.startTransaction();
    try {
      const [{ n: users }] = await qr.query('select count(*)::int as n from users');
      if (users > 0 && !args.force) {
        throw new Error(`PostgreSQL already has ${users} user(s). Re-run with --force to replace all PostgreSQL data with the SQLite copy.`);
      }
      await qr.query(`truncate ${TABLES.map((t) => t.name).join(', ')} cascade`);
      // Keep the copied restaurants.updated_at values: the touch trigger would overwrite them.
      await qr.query('alter table orders disable trigger orders_touch');
      for (const t of TABLES) {
        const cols = Object.keys(t.columns);
        const rows = source.get(t.name)!;
        for (let i = 0; i < rows.length; i += BATCH) {
          const chunk = rows.slice(i, i + BATCH);
          const params: unknown[] = [];
          const values = chunk.map((row) => `(${cols.map((c) => {
            params.push(convert(row[c], t.columns[c]));
            return `$${params.length}`;
          }).join(', ')})`);
          await qr.query(`insert into ${t.name} (${cols.join(', ')}) values ${values.join(', ')}`, params);
        }
      }
      await qr.query('alter table orders enable trigger orders_touch');

      const report = [];
      let mismatch = false;
      for (const t of TABLES) {
        const [{ n }] = await qr.query(`select count(*)::int as n from ${t.name}`);
        const expected = source.get(t.name)!.length;
        if (n !== expected) mismatch = true;
        report.push({ table: t.name, sqlite: expected, postgres: n, ok: n === expected });
      }
      console.table(report);
      if (mismatch) throw new Error('Row counts differ between SQLite and PostgreSQL; rolled back.');
      await qr.commitTransaction();
      console.log('Migration committed.');
    } catch (e) {
      await qr.rollbackTransaction();
      throw e;
    } finally {
      await qr.release();
    }
  } finally {
    await ds.destroy();
  }
}

main().catch((e) => {
  console.error(`Migration failed: ${e?.code ? `${e.code} ` : ''}${e?.message ?? e}`);
  if (e?.detail) console.error(`Detail: ${e.detail}`);
  process.exit(1);
});
