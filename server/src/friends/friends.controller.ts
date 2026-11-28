import { randomUUID } from 'node:crypto';
import { Controller, Delete, Get, HttpCode, Param, Post } from '@nestjs/common';
import { CurrentUser, JsonBody } from '../common/auth';
import { publicUser, UserRow } from '../common/dto';
import { HttpError } from '../common/http-error';
import { Db } from '../database/db.service';
import { SharingService } from '../sharing/sharing.service';

@Controller('api/friends')
export class FriendsController {
  constructor(private readonly db: Db, private readonly sharing: SharingService) {}

  @Get()
  async list(@CurrentUser() user: UserRow) {
    const rows = await this.db.all(
      `select f.id, f.status, f.requester_id, u.id as uid, u.email, u.phone, u.display_name
         from friendships f
         join users u on u.id = case when f.requester_id = $1 then f.addressee_id else f.requester_id end
        where $1 in (f.requester_id, f.addressee_id)`,
      user.id,
    );
    return rows.map((r) => ({
      id: r.id,
      status: r.status,
      direction: r.requester_id === user.id ? 'outgoing' : 'incoming',
      user: publicUser({ id: r.uid, email: r.email, phone: r.phone, display_name: r.display_name }),
    }));
  }

  @Post()
  @HttpCode(201)
  async request(@CurrentUser() user: UserRow, @JsonBody() body: any) {
    const addressee = await this.db.one('select id from users where id = $1', String(body.userId ?? ''));
    if (!addressee) throw new HttpError(404, 'User not found');
    if (addressee.id === user.id) throw new HttpError(400, 'Cannot befriend yourself');
    const id = randomUUID();
    try {
      await this.db.run('insert into friendships (id, requester_id, addressee_id) values ($1, $2, $3)', id, user.id, addressee.id);
    } catch {
      throw new HttpError(409, 'Friend request already exists');
    }
    return { id, status: 'pending' };
  }

  @Post(':id/accept')
  @HttpCode(200)
  async accept(@CurrentUser() user: UserRow, @Param('id') id: string) {
    const f = await this.db.one(`select * from friendships where id = $1 and addressee_id = $2 and status = 'pending'`, id, user.id);
    if (!f) throw new HttpError(404, 'Friend request not found');
    await this.db.run(`update friendships set status = 'accepted', updated_at = clock_timestamp() where id = $1`, f.id);
    return { id: f.id, status: 'accepted' };
  }

  // Declines (silent), cancels a pending request, or removes a friend. Removing a friend revokes
  // the orders the two shared with each other; copies already saved are independent and remain.
  @Delete(':id')
  @HttpCode(204)
  async remove(@CurrentUser() user: UserRow, @Param('id') id: string) {
    const f = await this.db.one('select * from friendships where id = $1 and $2 in (requester_id, addressee_id)', id, user.id);
    if (!f) throw new HttpError(404, 'Friendship not found');
    await this.db.tx(async (sql) => {
      await sql.run('delete from friendships where id = $1', f.id);
      if (f.status === 'accepted') {
        // Unfriending also revokes access gained through share links, both ways.
        await this.sharing.revokeLinkAccess(f.requester_id, f.addressee_id, sql);
        await this.sharing.revokeLinkAccess(f.addressee_id, f.requester_id, sql);
        await sql.run(
          'delete from order_shares where (shared_by = $1 and shared_with = $2) or (shared_by = $2 and shared_with = $1)',
          f.requester_id, f.addressee_id,
        );
      } else if (user.id === f.addressee_id) {
        // Declining a request from a link opener removes the link-shared orders from their Shared tab.
        await this.sharing.revokeLinkAccess(f.addressee_id, f.requester_id, sql);
      }
    });
  }
}
