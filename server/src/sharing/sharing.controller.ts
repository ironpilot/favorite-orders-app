import { randomBytes, randomUUID } from 'node:crypto';
import { Controller, Delete, Get, HttpCode, Inject, Param, Post } from '@nestjs/common';
import { CurrentUser, JsonBody } from '../common/auth';
import { LINK_INVALID_MESSAGE } from '../common/constants';
import { sha256 } from '../common/crypto';
import { orderDto, publicUser, UserRow } from '../common/dto';
import { HttpError } from '../common/http-error';
import { APP_URL } from '../common/options';
import { Db } from '../database/db.service';
import { OrdersService } from '../orders/orders.service';
import { SharingService } from './sharing.service';

@Controller('api')
export class SharingController {
  constructor(
    private readonly db: Db,
    private readonly orders: OrdersService,
    private readonly sharing: SharingService,
    @Inject(APP_URL) private readonly appUrl: string,
  ) {}

  // Shares an order with one friend ({ userId }) or several ({ userIds }). Only accepted friends
  // qualify, and an order cannot be shared twice with the same friend.
  @Post('orders/:id/shares')
  @HttpCode(201)
  async share(@CurrentUser() user: UserRow, @Param('id') id: string, @JsonBody() body: any) {
    await this.orders.ownOrder(user.id, id);
    const many = Array.isArray(body.userIds);
    const friendIds = [...new Set<string>((many ? body.userIds : [body.userId]).map((v: unknown) => String(v ?? '')))];
    if (friendIds.length === 0) throw new HttpError(400, 'Select at least one friend');
    for (const friendId of friendIds) {
      if (!(await this.sharing.areFriends(user.id, friendId))) throw new HttpError(403, 'Orders can only be shared with accepted friends');
      if (await this.db.one('select 1 from order_shares where order_id = $1 and shared_with = $2', id, friendId)) {
        throw new HttpError(409, 'Order already shared with this user');
      }
    }
    const created = await this.db.tx(async (sql) => {
      const result = [];
      for (const friendId of friendIds) {
        const shareId = randomUUID();
        await sql.run('insert into order_shares (id, order_id, shared_by, shared_with) values ($1, $2, $3, $4)', shareId, id, user.id, friendId);
        result.push({ id: shareId, orderId: id, sharedWith: friendId });
      }
      return result;
    });
    return many ? created : created[0];
  }

  // The owner sees who an order is shared with.
  @Get('orders/:id/shares')
  async listShares(@CurrentUser() user: UserRow, @Param('id') id: string) {
    await this.orders.ownOrder(user.id, id);
    const rows = await this.db.all(
      `select s.id as share_id, s.created_at as shared_at, s.link_id, u.id as uid, u.email, u.phone, u.display_name
         from order_shares s join users u on u.id = s.shared_with
        where s.order_id = $1 order by s.created_at`,
      id,
    );
    return rows.map((r) => ({
      id: r.share_id,
      sharedAt: r.shared_at,
      viaLink: r.link_id !== null,
      user: publicUser({ id: r.uid, email: r.email, phone: r.phone, display_name: r.display_name }),
    }));
  }

  // Saves an independent copy of a shared order. The copy goes under a restaurant the recipient can
  // see with the same name (their own first, then administrator-owned), or a new user-created one.
  @Post('shared/:id/save')
  @HttpCode(201)
  async saveCopy(@CurrentUser() user: UserRow, @Param('id') id: string) {
    const s = await this.db.one(
      `select s.order_id, r.name as restaurant_name from order_shares s
         join orders o on o.id = s.order_id join restaurants r on r.id = o.restaurant_id
        where s.id = $1 and s.shared_with = $2`,
      id, user.id,
    );
    if (!s) throw new HttpError(404, 'Shared order not found');
    const source = await this.orders.orderById(s.order_id);
    return this.db.tx(async (sql) => {
      let r = await sql.one(
        `select id from restaurants where (owner_id = $1 or owner_id is null) and name = $2
          order by owner_id is null limit 1`,
        user.id, s.restaurant_name,
      );
      if (!r) {
        r = { id: randomUUID() };
        await sql.run('insert into restaurants (id, owner_id, name) values ($1, $2, $3)', r.id, user.id, s.restaurant_name);
      }
      return this.orders.insertOrder(user.id, r.id, { title: source.title, notes: source.notes, items: source.items }, sql);
    });
  }

  @Get('shared')
  async listShared(@CurrentUser() user: UserRow) {
    const rows = await this.db.all(
      `select o.*, s.id as share_id, s.created_at as shared_at, r.name as restaurant_name,
              u.id as uid, u.email, u.phone, u.display_name
         from order_shares s
         join orders o on o.id = s.order_id
         join restaurants r on r.id = o.restaurant_id
         join users u on u.id = s.shared_by
        where s.shared_with = $1 order by s.created_at desc`,
      user.id,
    );
    const items = await this.orders.loadItems(rows.map((r) => r.id));
    return rows.map((r) => ({
      shareId: r.share_id,
      sharedAt: r.shared_at,
      restaurantName: r.restaurant_name,
      sharedBy: publicUser({ id: r.uid, email: r.email, phone: r.phone, display_name: r.display_name }),
      order: orderDto(r, items.get(r.id)),
    }));
  }

  @Delete('shares/:id')
  @HttpCode(204)
  async unshare(@CurrentUser() user: UserRow, @Param('id') id: string) {
    const s = await this.db.one('select * from order_shares where id = $1 and $2 in (shared_by, shared_with)', id, user.id);
    if (!s) throw new HttpError(404, 'Share not found');
    await this.db.tx(async (sql) => {
      await sql.run('delete from order_shares where id = $1', s.id);
      // When the owner removes a link opener, the opener cannot regain access through that link.
      if (s.link_id && s.shared_by === user.id) {
        await sql.run('update share_link_opens set revoked = true where link_id = $1 and user_id = $2', s.link_id, s.shared_with);
      }
    });
  }

  // The owner creates a reusable link with an expiry in hours, or none (expiresInHours null/absent).
  @Post('orders/:id/links')
  @HttpCode(201)
  async createLink(@CurrentUser() user: UserRow, @Param('id') id: string, @JsonBody() body: any) {
    await this.orders.ownOrder(user.id, id);
    const hours = body.expiresInHours;
    if (hours !== undefined && hours !== null && (typeof hours !== 'number' || !(hours > 0))) {
      throw new HttpError(400, 'expiresInHours must be a positive number');
    }
    const linkId = randomUUID();
    const token = randomBytes(24).toString('base64url');
    const expiresAt = hours ? Math.round(this.sharing.clock() + hours * 3_600_000) : null;
    await this.db.run('insert into share_links (id, order_id, owner_id, token_hash, expires_at) values ($1, $2, $3, $4, $5)',
      linkId, id, user.id, sha256(token), expiresAt);
    const link = await this.db.one('select * from share_links where id = $1', linkId);
    return { ...(await this.sharing.shareLinkDto(link)), token, url: `${this.appUrl}/link/${token}` };
  }

  // The owner sees each link of an order and everyone who opened it.
  @Get('orders/:id/links')
  async listLinks(@CurrentUser() user: UserRow, @Param('id') id: string) {
    await this.orders.ownOrder(user.id, id);
    const links = await this.db.all('select * from share_links where order_id = $1 order by created_at desc', id);
    return Promise.all(links.map((l) => this.sharing.shareLinkDto(l)));
  }

  // Disabling a link stops it working and removes the access everyone gained through it.
  @Delete('share-links/:id')
  @HttpCode(200)
  async disableLink(@CurrentUser() user: UserRow, @Param('id') id: string) {
    const l = await this.sharing.ownLink(user.id, id);
    await this.db.tx(async (sql) => {
      await sql.run('update share_links set disabled = true where id = $1', l.id);
      await sql.run('delete from order_shares where link_id = $1', l.id);
    });
    return this.sharing.shareLinkDto(await this.db.one('select * from share_links where id = $1', l.id));
  }

  // Removes one opener's access (friend or not); they cannot regain it through this link.
  @Delete('share-links/:id/openers/:userId')
  @HttpCode(200)
  async removeOpener(@CurrentUser() user: UserRow, @Param('id') id: string, @Param('userId') userId: string) {
    const l = await this.sharing.ownLink(user.id, id);
    const changes = await this.db.run('update share_link_opens set revoked = true where link_id = $1 and user_id = $2', l.id, userId);
    if (changes === 0) throw new HttpError(404, 'Opener not found');
    await this.db.run('delete from order_shares where link_id = $1 and shared_with = $2', l.id, userId);
    return this.sharing.shareLinkDto(l);
  }

  // Opening a link grants read-only access and adds the order to the opener's Shared tab.
  // friendPrompt tells the app to offer a friend request (not shown to friends or pending requests).
  @Post('links/:token/open')
  @HttpCode(200)
  async openLink(@CurrentUser() user: UserRow, @Param('token') token: string) {
    const l = await this.db.one('select * from share_links where token_hash = $1', sha256(token));
    if (!l || l.disabled || (l.expires_at !== null && l.expires_at <= this.sharing.clock())) {
      throw new HttpError(410, LINK_INVALID_MESSAGE);
    }
    const owner = publicUser((await this.db.one('select * from users where id = $1', l.owner_id))!);
    if (l.owner_id === user.id) return { own: true, orderId: l.order_id, owner, friendPrompt: false };
    const opened = await this.db.one('select * from share_link_opens where link_id = $1 and user_id = $2', l.id, user.id);
    if (opened?.revoked) throw new HttpError(410, LINK_INVALID_MESSAGE);
    const share = await this.db.tx(async (sql) => {
      if (!opened) await sql.run('insert into share_link_opens (link_id, user_id) values ($1, $2)', l.id, user.id);
      let s = await sql.one('select id from order_shares where order_id = $1 and shared_with = $2', l.order_id, user.id);
      if (!s) {
        s = { id: randomUUID() };
        await sql.run('insert into order_shares (id, order_id, shared_by, shared_with, link_id) values ($1, $2, $3, $4, $5)',
          s.id, l.order_id, l.owner_id, user.id, l.id);
      }
      return s;
    });
    const related = await this.db.one(
      'select 1 from friendships where (requester_id = $1 and addressee_id = $2) or (requester_id = $2 and addressee_id = $1)',
      user.id, l.owner_id,
    );
    return { own: false, shareId: share.id, orderId: l.order_id, owner, friendPrompt: !related };
  }
}
