// Administrator-managed data (restaurants with no owner and common toppings), maintained outside the app.
import { randomUUID } from 'node:crypto';
import { DataSource, EntityManager } from 'typeorm';
import { Sql } from './sql';

type Target = DataSource | EntityManager | Sql;
const toSql = (t: Target) => (t instanceof Sql ? t : new Sql(t instanceof DataSource ? t.manager : t));

/** Adds an administrator-owned restaurant (managed outside the app) unless one with this name exists. */
export async function addAdminRestaurant(target: Target, name: string): Promise<string> {
  const sql = toSql(target);
  const text = String(name ?? '').trim();
  if (!text) throw new Error('Restaurant name is required');
  const existing = await sql.one('select id from restaurants where owner_id is null and name = $1', text);
  if (existing) return existing.id;
  const id = randomUUID();
  await sql.run('insert into restaurants (id, owner_id, name) values ($1, null, $2)', id, text);
  return id;
}

/** Adds a common topping (managed outside the app) unless one with this name exists. */
export async function addAdminTopping(target: Target, name: string): Promise<string> {
  const sql = toSql(target);
  const text = String(name ?? '').trim();
  if (!text) throw new Error('Topping name is required');
  const existing = await sql.one('select id from toppings where lower(name) = lower($1)', text);
  if (existing) return existing.id;
  const id = randomUUID();
  await sql.run('insert into toppings (id, name) values ($1, $2)', id, text);
  return id;
}

/** Removes a common topping (managed outside the app). Saved orders keep their text. */
export async function removeAdminTopping(target: Target, name: string): Promise<void> {
  await toSql(target).run('delete from toppings where lower(name) = lower($1)', String(name ?? '').trim());
}
