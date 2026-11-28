import { Controller, Get, Query } from '@nestjs/common';
import { CurrentUser } from '../common/auth';
import { publicUser, UserRow } from '../common/dto';
import { Db } from '../database/db.service';

@Controller('api/users')
export class UsersController {
  constructor(private readonly db: Db) {}

  // Users can look up others by exact email or phone (never by name) to send friend requests.
  @Get()
  async search(@CurrentUser() user: UserRow, @Query('q') query?: string) {
    const q = String(query ?? '').trim();
    if (!q) return [];
    const rows = await this.db.all<UserRow>(
      'select * from users where id <> $1 and (lower(email) = lower($2) or phone = $2) limit 20',
      user.id, q,
    );
    return rows.map(publicUser);
  }
}
