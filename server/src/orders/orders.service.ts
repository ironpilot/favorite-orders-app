// Shared order and restaurant access rules. Users only see their own data plus orders explicitly
// shared with them by accepted friends.
import { randomUUID } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { LIMITS } from '../common/constants';
import { orderDto } from '../common/dto';
import { HttpError } from '../common/http-error';
import { Item, optionalText, parseItems } from '../common/validation';
import { Db } from '../database/db.service';
import { Sql } from '../database/sql';

@Injectable()
export class OrdersService {
  constructor(private readonly db: Db) {}

  // Users can see their own restaurants and administrator-owned ones (null owner).
  async visibleRestaurant(userId: string, id: string, sql: Sql = this.db) {
    const r = await sql.one('select * from restaurants where id = $1 and (owner_id = $2 or owner_id is null)', id, userId);
    if (!r) throw new HttpError(404, 'Restaurant not found');
    return r;
  }

  // Only user-created restaurants can be renamed or removed by their owner.
  async ownRestaurant(userId: string, id: string) {
    const r = await this.visibleRestaurant(userId, id);
    if (r.owner_id === null) throw new HttpError(403, 'Administrator-owned restaurants cannot be changed');
    return r;
  }

  async ownOrder(userId: string, id: string) {
    const o = await this.db.one('select * from orders where id = $1 and owner_id = $2', id, userId);
    if (!o) throw new HttpError(404, 'Order not found');
    return o;
  }

  async loadItems(orderIds: string[], sql: Sql = this.db): Promise<Map<string, Item[]>> {
    const byOrder = new Map<string, Item[]>(orderIds.map((id) => [id, []]));
    if (orderIds.length === 0) return byOrder;
    const items = await sql.all('select * from order_items where order_id = any($1) order by position', orderIds);
    const byItem = new Map<string, Item>();
    for (const it of items) {
      const dto: Item = { name: it.name, quantity: it.quantity, customizations: [] };
      byItem.set(it.id, dto);
      byOrder.get(it.order_id)!.push(dto);
    }
    if (items.length > 0) {
      const customs = await sql.all(
        'select * from order_item_customizations where item_id = any($1) order by position',
        items.map((it) => it.id),
      );
      for (const c of customs) {
        byItem.get(c.item_id)!.customizations.push(
          c.kind === 'substitute'
            ? { kind: c.kind, ingredient: c.ingredient, insteadOf: c.instead_of }
            : { kind: c.kind, ingredient: c.ingredient },
        );
      }
    }
    return byOrder;
  }

  async ordersDto(rows: any[], sql: Sql = this.db) {
    const items = await this.loadItems(rows.map((o) => o.id), sql);
    return rows.map((o) => orderDto(o, items.get(o.id)));
  }

  async orderById(id: string, sql: Sql = this.db) {
    return (await this.ordersDto([await sql.one('select * from orders where id = $1', id)], sql))[0];
  }

  async writeItems(orderId: string, items: Item[], sql: Sql): Promise<void> {
    await sql.run('delete from order_items where order_id = $1', orderId);
    for (const [i, item] of items.entries()) {
      const itemId = randomUUID();
      await sql.run('insert into order_items (id, order_id, position, name, quantity) values ($1, $2, $3, $4, $5)',
        itemId, orderId, i, item.name, item.quantity);
      for (const [j, c] of item.customizations.entries()) {
        await sql.run(
          `insert into order_item_customizations (id, item_id, position, kind, ingredient, instead_of)
           values ($1, $2, $3, $4, $5, $6)`,
          randomUUID(), itemId, j, c.kind, c.ingredient, c.insteadOf ?? null,
        );
      }
    }
  }

  // A restaurant's first order becomes its default. Any owner id sent by the client is ignored.
  async insertOrder(userId: string, restaurantId: string, body: any, sql: Sql = this.db) {
    const id = randomUUID();
    const items = parseItems(body.items);
    const title = optionalText(body.title, 'title', LIMITS.title) ?? '';
    const notes = optionalText(body.notes, 'notes', LIMITS.notes);
    return sql.tx(async (t) => {
      const hasOrders = !!(await t.one('select 1 from orders where restaurant_id = $1 and owner_id = $2', restaurantId, userId));
      const isDefault = body.isDefault === true || !hasOrders;
      if (isDefault) await t.run('update orders set is_default = false where restaurant_id = $1 and owner_id = $2', restaurantId, userId);
      await t.run(
        `insert into orders (id, owner_id, restaurant_id, title, notes, is_default)
         values ($1, $2, $3, $4, $5, $6)`,
        id, userId, restaurantId, title, notes, isDefault,
      );
      await this.writeItems(id, items, t);
      return this.orderById(id, t);
    });
  }
}
