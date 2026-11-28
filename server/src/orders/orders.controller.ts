import { randomUUID } from 'node:crypto';
import { Controller, Delete, Get, HttpCode, Param, Patch, Post } from '@nestjs/common';
import { CurrentUser, JsonBody } from '../common/auth';
import { LIMITS } from '../common/constants';
import { UserRow } from '../common/dto';
import { HttpError } from '../common/http-error';
import { optionalText, parseItems, requireText } from '../common/validation';
import { Db } from '../database/db.service';
import { OrdersService } from './orders.service';

@Controller('api/orders')
export class OrdersController {
  constructor(private readonly db: Db, private readonly orders: OrdersService) {}

  // Restaurants are created only by saving an order. Picking a suggestion sends restaurantId
  // (administrator-owned or the user's own). A typed name is matched exactly against the user's own
  // restaurants; otherwise a new user-created restaurant is made. Different spellings stay separate.
  @Post()
  @HttpCode(201)
  async create(@CurrentUser() user: UserRow, @JsonBody() body: any) {
    if (body.restaurantId !== undefined && body.restaurantId !== null) {
      const r = await this.orders.visibleRestaurant(user.id, String(body.restaurantId));
      return this.orders.insertOrder(user.id, r.id, body);
    }
    const name = requireText(body.restaurantName, 'restaurantName', LIMITS.restaurantName);
    parseItems(body.items);
    return this.db.tx(async (sql) => {
      let r = await sql.one('select id from restaurants where owner_id = $1 and name = $2', user.id, name);
      if (!r) {
        r = { id: randomUUID() };
        await sql.run('insert into restaurants (id, owner_id, name) values ($1, $2, $3)', r.id, user.id, name);
      }
      return this.orders.insertOrder(user.id, r.id, body, sql);
    });
  }

  @Get(':id')
  async get(@CurrentUser() user: UserRow, @Param('id') id: string) {
    const o = await this.db.one(
      `select o.* from orders o where o.id = $1 and (o.owner_id = $2
         or exists (select 1 from order_shares s where s.order_id = o.id and s.shared_with = $2))`,
      id, user.id,
    );
    if (!o) throw new HttpError(404, 'Order not found');
    return (await this.orders.ordersDto([o]))[0];
  }

  // Orders cannot be moved to another restaurant (v1); the owner id cannot be changed either.
  @Patch(':id')
  async update(@CurrentUser() user: UserRow, @Param('id') id: string, @JsonBody() body: any) {
    const o = await this.orders.ownOrder(user.id, id);
    if (body.restaurantId !== undefined && body.restaurantId !== o.restaurant_id) {
      throw new HttpError(400, 'An order cannot be moved to a different restaurant');
    }
    if (body.restaurantName !== undefined) {
      throw new HttpError(400, 'An order cannot be moved to a different restaurant');
    }
    const items = body.items !== undefined ? parseItems(body.items) : null;
    const title = body.title !== undefined ? optionalText(body.title, 'title', LIMITS.title) ?? '' : o.title;
    const notes = body.notes !== undefined ? optionalText(body.notes, 'notes', LIMITS.notes) : o.notes;
    await this.db.tx(async (sql) => {
      if (body.isDefault === true) {
        await sql.run('update orders set is_default = false where restaurant_id = $1 and owner_id = $2', o.restaurant_id, user.id);
      }
      await sql.run(
        'update orders set title = $1, notes = $2, is_default = $3, updated_at = clock_timestamp() where id = $4',
        title, notes,
        body.isDefault !== undefined ? Boolean(body.isDefault) : o.is_default,
        o.id,
      );
      if (items) await this.orders.writeItems(o.id, items, sql);
    });
    return this.orders.orderById(o.id);
  }

  // Deleting the default order promotes the most recently updated remaining order.
  @Delete(':id')
  @HttpCode(204)
  async remove(@CurrentUser() user: UserRow, @Param('id') id: string) {
    const o = await this.orders.ownOrder(user.id, id);
    await this.db.tx(async (sql) => {
      await sql.run('delete from orders where id = $1', o.id);
      if (o.is_default) {
        await sql.run(
          `update orders set is_default = true where id =
             (select id from orders where restaurant_id = $1 and owner_id = $2
               order by updated_at desc, created_at desc limit 1)`,
          o.restaurant_id, user.id,
        );
      }
    });
  }
}
