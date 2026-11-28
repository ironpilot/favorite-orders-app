// TypeORM data source settings. Every connection uses PG_SCHEMA as its search_path, and
// migrations run on startup (schema, then the administrator seed data).
import { Client } from 'pg';
import { DataSource, DataSourceOptions } from 'typeorm';
import { PgSettings, pgSettings } from '../config/env';
import { ENTITIES } from './entities';
import { InitialSchema1764240000000 } from './migrations/1764240000000-InitialSchema';
import { SeedCommonRestaurants1764240000001 } from './migrations/1764240000001-SeedCommonRestaurants';
import { SeedCommonToppings1764240000002 } from './migrations/1764240000002-SeedCommonToppings';

export const MIGRATIONS = [InitialSchema1764240000000, SeedCommonRestaurants1764240000001, SeedCommonToppings1764240000002];

const quoteIdent = (name: string) => `"${name.replace(/"/g, '""')}"`;

export function dataSourceOptions(s: PgSettings = pgSettings()): DataSourceOptions {
  return {
    type: 'postgres',
    host: s.host,
    port: s.port,
    username: s.username,
    password: s.password,
    database: s.database,
    schema: s.schema,
    entities: ENTITIES,
    migrations: MIGRATIONS,
    migrationsRun: true,
    migrationsTransactionMode: 'each',
    synchronize: false,
    // Failed queries surface as API errors (unexpected ones are logged by the exception filter).
    logging: false,
    extra: { options: `-c search_path=${quoteIdent(s.schema)}` },
  };
}

/** Creates the schema if it does not exist (TypeORM keeps its migrations table there). */
export async function ensureSchema(s: PgSettings): Promise<void> {
  const client = new Client({ host: s.host, port: s.port, user: s.username, password: s.password, database: s.database });
  await client.connect();
  try {
    await client.query(`create schema if not exists ${quoteIdent(s.schema)}`);
  } finally {
    await client.end();
  }
}

/** Drops the schema and everything in it (used by tests). */
export async function dropSchema(s: PgSettings): Promise<void> {
  const client = new Client({ host: s.host, port: s.port, user: s.username, password: s.password, database: s.database });
  await client.connect();
  try {
    await client.query(`drop schema if exists ${quoteIdent(s.schema)} cascade`);
  } finally {
    await client.end();
  }
}

/** Opens a data source with migrations applied (for scripts outside Nest). */
export async function openDataSource(s: PgSettings = pgSettings()): Promise<DataSource> {
  await ensureSchema(s);
  const ds = new DataSource(dataSourceOptions(s));
  await ds.initialize();
  return ds;
}
