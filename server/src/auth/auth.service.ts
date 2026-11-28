import { randomBytes, randomInt, randomUUID } from 'node:crypto';
import { Inject, Injectable } from '@nestjs/common';
import { ACCESS_TTL_MS, REFRESH_TTL_MS, RESEND_PER_HOUR, RESEND_PER_MINUTE, VERIFICATION_TTL_MS } from '../common/constants';
import { sha256 } from '../common/crypto';
import { publicUser, UserRow } from '../common/dto';
import { HttpError } from '../common/http-error';
import { CLOCK, Clock, MAILER, Mailer } from '../common/options';
import { Db } from '../database/db.service';
import { Sql } from '../database/sql';

@Injectable()
export class AuthService {
  constructor(
    private readonly db: Db,
    @Inject(MAILER) private readonly mailer: Mailer,
    @Inject(CLOCK) readonly clock: Clock,
  ) {}

  findUser(id: string, sql: Sql = this.db): Promise<UserRow | undefined> {
    return sql.one<UserRow>('select * from users where id = $1', id);
  }

  latestVerification(userId: string, sql: Sql = this.db) {
    return sql.one(
      'select * from email_verifications where user_id = $1 and not invalidated order by created_at desc limit 1',
      userId,
    );
  }

  latestEmailChange(userId: string, sql: Sql = this.db) {
    return sql.one(
      'select * from email_changes where user_id = $1 and not invalidated order by created_at desc limit 1',
      userId,
    );
  }

  async accountDto(u: UserRow, sql: Sql = this.db) {
    const pending = u.email_verified_at ? null : await this.latestVerification(u.id, sql);
    const change = await this.latestEmailChange(u.id, sql);
    return {
      ...publicUser(u),
      emailVerified: !!u.email_verified_at,
      verificationExpiresAt: pending ? new Date(pending.expires_at).toISOString() : null,
      pendingEmail: change ? change.new_email : null,
      pendingEmailExpiresAt: change ? new Date(change.expires_at).toISOString() : null,
    };
  }

  async emailTaken(email: string, userId: string): Promise<boolean> {
    return !!(await this.db.one('select 1 from users where lower(email) = lower($1) and id <> $2', email, userId));
  }

  // Sends a 6-digit code to the new address; the old email stays active until it is confirmed.
  async sendEmailChange(user: UserRow, newEmail: string): Promise<void> {
    const t = this.clock();
    const code = String(randomInt(0, 1_000_000)).padStart(6, '0');
    const expiresAt = t + VERIFICATION_TTL_MS;
    await this.db.tx(async (sql) => {
      await sql.run('update email_changes set invalidated = true where user_id = $1', user.id);
      await sql.run(
        'insert into email_changes (id, user_id, new_email, code_hash, expires_at, created_at) values ($1, $2, $3, $4, $5, $6)',
        randomUUID(), user.id, newEmail, sha256(code), expiresAt, t,
      );
    });
    this.mailer.send({
      to: newEmail,
      subject: 'Confirm your new email',
      text: `Your Favorite Order email change code is ${code}. It expires at ${new Date(expiresAt).toISOString()} (15 minutes).`,
      code,
    });
  }

  async checkResendLimits(table: 'email_verifications' | 'email_changes', userId: string): Promise<void> {
    const t = this.clock();
    const count = async (since: number) => (await this.db.one(
      `select count(*) as n from ${table} where user_id = $1 and created_at > $2`, userId, since,
    )).n;
    if (await count(t - 60_000) >= RESEND_PER_MINUTE) throw new HttpError(429, 'Please wait a minute before requesting another code');
    if (await count(t - 3_600_000) >= RESEND_PER_HOUR) throw new HttpError(429, 'Too many codes requested; try again later');
  }

  // Sends a fresh 6-digit code valid for 15 minutes; it invalidates any earlier code.
  async sendVerification(user: UserRow): Promise<void> {
    const t = this.clock();
    const code = String(randomInt(0, 1_000_000)).padStart(6, '0');
    const expiresAt = t + VERIFICATION_TTL_MS;
    await this.db.tx(async (sql) => {
      await sql.run('update email_verifications set invalidated = true where user_id = $1', user.id);
      await sql.run(
        'insert into email_verifications (id, user_id, code_hash, expires_at, created_at) values ($1, $2, $3, $4, $5)',
        randomUUID(), user.id, sha256(code), expiresAt, t,
      );
    });
    this.mailer.send({
      to: user.email,
      subject: 'Your verification code',
      text: `Your Favorite Order verification code is ${code}. It expires at ${new Date(expiresAt).toISOString()} (15 minutes).`,
      code,
    });
  }

  // Issues a 1-hour access token and an opaque 14-day refresh token (stored hashed).
  // A rotated refresh token keeps the original 14-day expiry so the session cannot be extended forever.
  async issueSession(user: UserRow, refreshExpiresAt = this.clock() + REFRESH_TTL_MS, sql: Sql = this.db) {
    const token = randomBytes(32).toString('hex');
    const accessExpiresAt = this.clock() + ACCESS_TTL_MS;
    await sql.run('insert into sessions (token, user_id, expires_at) values ($1, $2, $3)', token, user.id, accessExpiresAt);
    const refreshToken = randomBytes(32).toString('hex');
    await sql.run('insert into refresh_tokens (token_hash, user_id, session_token, expires_at) values ($1, $2, $3, $4)',
      sha256(refreshToken), user.id, token, refreshExpiresAt);
    return {
      token,
      accessExpiresAt: new Date(accessExpiresAt).toISOString(),
      refreshToken,
      refreshExpiresAt: new Date(refreshExpiresAt).toISOString(),
      user: await this.accountDto(user, sql),
    };
  }
}
