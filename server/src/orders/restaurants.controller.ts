import { Controller, Delete, Get, HttpCode, Param, Patch, Post, Query } from '@nestjs/common';
import { CurrentUser, JsonBody } from '../common/auth';
import { LIMITS } from '../common/constants';
import { restaurantDto, UserRow } from '../common/dto';
import { HttpError } from '../common/http-error';
import { requireText } from '../common/validation';
import { Db } from '../database/db.service';
import { OrdersService } from './orders.service';

@Controller('api')
export class RestaurantsController {
  constructor(private readonly db: Db, private readonly orders: OrdersService) {}

  // The list holds the user's own restaurants plus administrator-owned ones where they saved an order.
  // For administrator-owned restaurants, "updated" reflects only this user's orders.
  @Get('restaurants')
  async list(@CurrentUser() user: UserRow) {
    const rows = await this.db.all(
      `select * from (
         select r.id, r.name, r.owner_id,
                case when r.owner_id is null
                     then (select max(o.updated_at) from orders o where o.restaurant_id = r.id and o.owner_id = $1)
                     else r.updated_at end as updated_at,
                (select count(*) from orders o where o.restaurant_id = r.id and o.owner_id = $1) as order_count,
                (select o.id from orders o where o.restaurant_id = r.id and o.owner_id = $1 and o.is_default limit 1) as default_order_id,
                exists (select 1 from orders o join order_shares s on s.order_id = o.id
                         where o.restaurant_id = r.id and o.owner_id = $1) as shared
           from restaurants r
          where r.owner_id = $1
             or (r.owner_id is null and exists (select 1 from orders o where o.restaurant_id = r.id and o.owner_id = $1))
       ) t order by updated_at desc nulls last`,
      user.id,
    );
    const defaults = await this.orders.loadItems(rows.map((r) => r.default_order_id).filter(Boolean));
    // Distinct item names across all of the user's orders at each restaurant, for search.
    const itemNames = new Map<string, string[]>();
    for (const { restaurant_id: rid, name } of await this.db.all(
      `select distinct o.restaurant_id, i.name from order_items i join orders o on o.id = i.order_id
        where o.owner_id = $1`,
      user.id,
    )) {
      if (!itemNames.has(rid)) itemNames.set(rid, []);
      itemNames.get(rid)!.push(name);
    }
    return rows.map((r) => ({
      id: r.id,
      name: r.name,
      orderCount: r.order_count,
      defaultItems: r.default_order_id ? defaults.get(r.default_order_id)!.map((i) => i.name) : [],
      itemNames: itemNames.get(r.id) ?? [],
      adminOwned: r.owner_id === null,
      shared: Boolean(r.shared),
      updatedAt: r.updated_at,
    }));
  }

  // Auto-fill for the add-order flow: administrator-owned and the user's own restaurants.
  @Get('restaurant-suggestions')
  async suggestions(@CurrentUser() user: UserRow, @Query('q') query?: string) {
    const q = `%${String(query ?? '').trim()}%`;
    const rows = await this.db.all(
      `select * from restaurants where (owner_id = $1 or owner_id is null) and name ilike $2
        order by lower(name), owner_id is null limit 10`,
      user.id, q,
    );
    return rows.map(restaurantDto);
  }

  // Auto-fill for customizations: administrator-maintained toppings (table `toppings`, seeded
  // outside the app) plus ingredients the user used before. Suggestions never restrict input.
  @Get('toppings')
  async toppings(@CurrentUser() user: UserRow, @Query('q') query?: string) {
    const q = String(query ?? '').trim().toLowerCase();
    const used = (await this.db.all(
      `select distinct c.ingredient as name from order_item_customizations c
         join order_items i on i.id = c.item_id join orders o on o.id = i.order_id
        where o.owner_id = $1
       union
       select distinct c.instead_of from order_item_customizations c
         join order_items i on i.id = c.item_id join orders o on o.id = i.order_id
        where o.owner_id = $1 and c.instead_of is not null`,
      user.id,
    )).map((r) => r.name as string);
    const seen = new Set<string>();
    const result: string[] = [];
    const common = (await this.db.all('select name from toppings')).map((r) => r.name as string);
    for (const name of [...used, ...common]) {
      const key = name.toLowerCase();
      if (seen.has(key) || !key.includes(q)) continue;
      seen.add(key);
      result.push(name);
    }
    return result.sort((a, b) => a.localeCompare(b)).slice(0, 10);
  }

  @Get('restaurants/:id')
  async get(@CurrentUser() user: UserRow, @Param('id') id: string) {
    return restaurantDto(await this.orders.visibleRestaurant(user.id, id));
  }

  @Patch('restaurants/:id')
  async rename(@CurrentUser() user: UserRow, @Param('id') id: string, @JsonBody() body: any) {
    await this.orders.ownRestaurant(user.id, id);
    const name = requireText(body.name, 'name', LIMITS.restaurantName);
    await this.db.run('update restaurants set name = $1, updated_at = clock_timestamp() where id = $2', name, id);
    return { id, name };
  }

  // Removing a restaurant that still has orders requires ?confirm=true.
  @Delete('restaurants/:id')
  @HttpCode(204)
  async remove(@CurrentUser() user: UserRow, @Param('id') id: string, @Query('confirm') confirm?: string) {
    await this.orders.ownRestaurant(user.id, id);
    const { n } = (await this.db.one('select count(*) as n from orders where restaurant_id = $1', id))!;
    if (n > 0 && confirm !== 'true') throw new HttpError(409, 'Restaurant has orders; confirm removal');
    await this.db.run('delete from restaurants where id = $1', id);
  }

  @Get('restaurants/:id/orders')
  async listOrders(@CurrentUser() user: UserRow, @Param('id') id: string) {
    await this.orders.visibleRestaurant(user.id, id);
    const rows = await this.db.all('select * from orders where restaurant_id = $1 and owner_id = $2 order by updated_at desc', id, user.id);
    const sharedIds = new Set((await this.db.all(
      `select distinct s.order_id from order_shares s join orders o on o.id = s.order_id
        where o.restaurant_id = $1 and o.owner_id = $2`,
      id, user.id,
    )).map((r) => r.order_id));
    return (await this.orders.ordersDto(rows)).map((o) => ({ ...o, shared: sharedIds.has(o.id) }));
  }

  @Post('restaurants/:id/orders')
  @HttpCode(201)
  async addOrder(@CurrentUser() user: UserRow, @Param('id') id: string, @JsonBody() body: any) {
    await this.orders.visibleRestaurant(user.id, id);
    return this.orders.insertOrder(user.id, id, body);
  }
}
