import { Inject, Injectable } from '@nestjs/common';
import { publicUser } from '../common/dto';
import { HttpError } from '../common/http-error';
import { CLOCK, Clock } from '../common/options';
import { Db } from '../database/db.service';
import { Sql } from '../database/sql';

@Injectable()
export class SharingService {
  constructor(private readonly db: Db, @Inject(CLOCK) readonly clock: Clock) {}

  async areFriends(a: string, b: string): Promise<boolean> {
    return !!(await this.db.one(
      `select 1 from friendships where status = 'accepted'
         and ((requester_id = $1 and addressee_id = $2) or (requester_id = $2 and addressee_id = $1))`,
      a, b,
    ));
  }

  // Revokes link-granted access the owner gave to a user: the share goes and the opener cannot reopen it.
  async revokeLinkAccess(ownerId: string, userId: string, sql: Sql = this.db): Promise<void> {
    await sql.run(
      `update share_link_opens set revoked = true where user_id = $1
         and link_id in (select id from share_links where owner_id = $2)`,
      userId, ownerId,
    );
    await sql.run('delete from order_shares where shared_by = $1 and shared_with = $2 and link_id is not null', ownerId, userId);
  }

  async shareLinkDto(l: any, sql: Sql = this.db) {
    const openers = await sql.all(
      `select o.opened_at, o.revoked, u.id as uid, u.email, u.phone, u.display_name
         from share_link_opens o join users u on u.id = o.user_id
        where o.link_id = $1 order by o.opened_at`,
      l.id,
    );
    const expired = l.expires_at !== null && l.expires_at <= this.clock();
    return {
      id: l.id,
      orderId: l.order_id,
      expiresAt: l.expires_at === null ? null : new Date(l.expires_at).toISOString(),
      disabled: l.disabled === true,
      active: !l.disabled && !expired,
      createdAt: l.created_at,
      openers: openers.map((o) => ({
        openedAt: o.opened_at,
        revoked: o.revoked === true,
        user: publicUser({ id: o.uid, email: o.email, phone: o.phone, display_name: o.display_name }),
      })),
    };
  }

  async ownLink(userId: string, id: string) {
    const l = await this.db.one('select * from share_links where id = $1 and owner_id = $2', id, userId);
    if (!l) throw new HttpError(404, 'Share link not found');
    return l;
  }
}
