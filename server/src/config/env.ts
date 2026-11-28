// Loads server/.env (if present) into process.env without overriding variables already set.
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';

let loaded = false;

export function loadEnv(file = resolve(__dirname, '..', '..', '..', '.env')): void {
  if (loaded) return;
  loaded = true;
  if (existsSync(file)) process.loadEnvFile(file);
}

export interface PgSettings {
  host: string;
  port: number;
  username: string;
  password: string;
  database: string;
  schema: string;
}

// PostgreSQL connection settings: PG_HOST, PG_PORT, PG_USER, PG_PASS, PG_DATABASE, PG_SCHEMA.
export function pgSettings(overrides: Partial<PgSettings> = {}): PgSettings {
  loadEnv();
  const env = process.env;
  return {
    host: env.PG_HOST ?? 'localhost',
    port: Number(env.PG_PORT ?? 5432),
    username: env.PG_USER ?? 'postgres',
    password: env.PG_PASS ?? '',
    database: env.PG_DATABASE ?? 'postgres',
    schema: env.PG_SCHEMA || 'public',
    ...overrides,
  };
}

/** Describes the target without secrets, for logs. */
export function describePg(s: PgSettings): string {
  return `postgres://${s.username}@${s.host}:${s.port}/${s.database} (schema: ${s.schema})`;
}
