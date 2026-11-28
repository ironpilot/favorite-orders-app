// Thin helpers over a TypeORM EntityManager for hand-written PostgreSQL queries ($1, $2, ... parameters).
import { EntityManager } from 'typeorm';
import { types } from 'pg';

// bigint (count(*), millisecond timestamps) as JS numbers instead of strings.
types.setTypeParser(types.builtins.INT8, (v) => Number(v));

// TypeORM returns [rows, affectedCount] for UPDATE/DELETE and plain rows otherwise.
function unwrap(result: unknown): { rows: any[]; count: number } {
  if (Array.isArray(result) && result.length === 2 && Array.isArray(result[0]) && typeof result[1] === 'number') {
    return { rows: result[0], count: result[1] };
  }
  const rows = Array.isArray(result) ? result : [];
  return { rows, count: rows.length };
}

export class Sql {
  constructor(readonly manager: EntityManager) {}

  async all<T = any>(text: string, ...params: unknown[]): Promise<T[]> {
    return unwrap(await this.manager.query(text, params)).rows;
  }

  async one<T = any>(text: string, ...params: unknown[]): Promise<T | undefined> {
    return (await this.all<T>(text, ...params))[0];
  }

  /** Runs a statement and returns the number of affected rows. */
  async run(text: string, ...params: unknown[]): Promise<number> {
    return unwrap(await this.manager.query(text, params)).count;
  }

  /** Runs fn in a transaction (or the current one, if already inside a transaction). */
  async tx<T>(fn: (sql: Sql) => Promise<T>): Promise<T> {
    if (this.manager.queryRunner?.isTransactionActive) return fn(this);
    return this.manager.transaction((m) => fn(new Sql(m)));
  }
}

export function isUniqueViolation(e: unknown): boolean {
  const err = e as { code?: string; driverError?: { code?: string } };
  return err?.code === '23505' || err?.driverError?.code === '23505';
}
