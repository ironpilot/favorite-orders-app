import { randomBytes, randomUUID } from 'node:crypto';
import { Controller, Delete, Get, HttpCode, Inject, Patch, Post } from '@nestjs/common';
import { AllowUnverified, CurrentUser, JsonBody, Public, Token } from '../common/auth';
import {
  DUPLICATE_ACCOUNT_MESSAGE, REFRESH_INVALID_MESSAGE, RESET_REQUESTED_MESSAGE, RESET_TTL_MS,
} from '../common/constants';
import { hashPassword, sha256, verifyPassword } from '../common/crypto';
import { UserRow } from '../common/dto';
import { HttpError } from '../common/http-error';
import { APP_URL, MAILER, Mailer } from '../common/options';
import { EMAIL_RE, normalizePhone, requireText, validatePassword } from '../common/validation';
import { Db } from '../database/db.service';
import { isUniqueViolation } from '../database/sql';
import { AuthService } from './auth.service';

@Controller('api/auth')
export class AuthController {
  constructor(
    private readonly db: Db,
    private readonly auth: AuthService,
    @Inject(MAILER) private readonly mailer: Mailer,
    @Inject(APP_URL) private readonly appUrl: string,
  ) {}

  private get clock() {
    return this.auth.clock;
  }

  @Public()
  @Post('signup')
  @HttpCode(201)
  async signup(@JsonBody() body: any) {
    const displayName = requireText(body.displayName, 'Name', 100);
    const email = requireText(body.email, 'Email', 254);
    if (!EMAIL_RE.test(email)) throw new HttpError(400, 'Enter a valid email address');
    const phone = normalizePhone(body.phone);
    validatePassword(body.password);
    // One shared message for email and phone so sign-up never reveals which detail is taken.
    if (await this.db.one('select 1 from users where lower(email) = lower($1) or phone = $2', email, phone)) {
      throw new HttpError(409, DUPLICATE_ACCOUNT_MESSAGE);
    }
    const id = randomUUID();
    try {
      await this.db.run(
        'insert into users (id, email, phone, display_name, password_hash) values ($1, $2, $3, $4, $5)',
        id, email, phone, displayName, hashPassword(body.password),
      );
    } catch (e) {
      if (isUniqueViolation(e)) throw new HttpError(409, DUPLICATE_ACCOUNT_MESSAGE);
      throw e;
    }
    const created = (await this.auth.findUser(id))!;
    await this.auth.sendVerification(created);
    return this.auth.issueSession(created);
  }

  @Public()
  @Post('signin')
  @HttpCode(200)
  async signin(@JsonBody() body: any) {
    const user = await this.db.one<UserRow>('select * from users where lower(email) = lower($1)', String(body.email ?? '').trim());
    if (!user || typeof body.password !== 'string' || !verifyPassword(body.password, user.password_hash)) {
      throw new HttpError(401, 'Invalid email or password');
    }
    return this.auth.issueSession(user);
  }

  // Exchanges a refresh token for a new access token and a rotated refresh token. The old one stops
  // working; presenting a revoked (reused) token is rejected and revokes the whole account's sessions.
  @Public()
  @Post('refresh')
  @HttpCode(200)
  async refresh(@JsonBody() body: any) {
    const r = await this.db.one('select * from refresh_tokens where token_hash = $1', sha256(String(body.refreshToken ?? '')));
    if (!r) throw new HttpError(401, REFRESH_INVALID_MESSAGE);
    if (r.revoked) {
      if (r.rotated) {
        await this.db.run('update refresh_tokens set revoked = true where user_id = $1', r.user_id);
        await this.db.run('delete from sessions where user_id = $1', r.user_id);
      }
      throw new HttpError(401, REFRESH_INVALID_MESSAGE);
    }
    if (r.expires_at <= this.clock()) throw new HttpError(401, REFRESH_INVALID_MESSAGE);
    const user = await this.auth.findUser(r.user_id);
    if (!user) throw new HttpError(401, REFRESH_INVALID_MESSAGE);
    return this.db.tx(async (sql) => {
      await sql.run('update refresh_tokens set revoked = true, rotated = true where token_hash = $1', r.token_hash);
      await sql.run('delete from sessions where token = $1', r.session_token);
      return this.auth.issueSession(user, r.expires_at, sql);
    });
  }

  // Signing out revokes the session token and its refresh token; the client also clears them locally.
  // Works with an expired access token as long as the refresh token is sent.
  @Public()
  @Post('signout')
  @HttpCode(204)
  async signout(@Token() token: string, @JsonBody() body: any) {
    await this.db.run('update refresh_tokens set revoked = true where session_token = $1 or token_hash = $2',
      token, sha256(String(body.refreshToken ?? '')));
    await this.db.run('delete from sessions where token = $1', token);
  }

  @AllowUnverified()
  @Get('me')
  me(@CurrentUser() user: UserRow) {
    return this.auth.accountDto(user);
  }

  // Deleting the account needs the password as confirmation. Foreign keys cascade to sessions,
  // refresh tokens, restaurants, orders, shares, share links and friendships.
  @AllowUnverified()
  @Delete('me')
  @HttpCode(204)
  async deleteMe(@CurrentUser() user: UserRow, @JsonBody() body: any) {
    if (body.confirm !== true) throw new HttpError(400, 'Confirm that you want to delete your account');
    if (typeof body.password !== 'string' || !verifyPassword(body.password, user.password_hash)) {
      throw new HttpError(400, 'Password is incorrect');
    }
    await this.db.run('delete from users where id = $1', user.id);
  }

  // Edit profile. Email and phone stay unique (one generic error). A new email must be confirmed
  // with a code before it replaces the old one. Changing the password needs the current one and
  // signs out the account's other sessions.
  @Patch('me')
  async updateMe(@CurrentUser() user: UserRow, @Token() token: string, @JsonBody() body: any) {
    const displayName = body.displayName !== undefined ? requireText(body.displayName, 'Name', 100) : user.display_name;
    const phone = body.phone !== undefined ? normalizePhone(body.phone) : user.phone;
    let newEmail: string | null = null;
    if (body.email !== undefined) {
      const email = requireText(body.email, 'Email', 254);
      if (!EMAIL_RE.test(email)) throw new HttpError(400, 'Enter a valid email address');
      if (email.toLowerCase() !== user.email.toLowerCase()) newEmail = email;
    }
    if (body.password !== undefined) {
      if (typeof body.currentPassword !== 'string' || !verifyPassword(body.currentPassword, user.password_hash)) {
        throw new HttpError(400, 'Current password is incorrect');
      }
      validatePassword(body.password);
    }
    if ((newEmail && await this.auth.emailTaken(newEmail, user.id))
      || (phone && await this.db.one('select 1 from users where phone = $1 and id <> $2', phone, user.id))) {
      throw new HttpError(409, DUPLICATE_ACCOUNT_MESSAGE);
    }
    try {
      await this.db.tx(async (sql) => {
        await sql.run('update users set display_name = $1, phone = $2, updated_at = clock_timestamp() where id = $3', displayName, phone, user.id);
        if (body.password !== undefined) {
          await sql.run('update users set password_hash = $1 where id = $2', hashPassword(body.password), user.id);
          await sql.run('update refresh_tokens set revoked = true where user_id = $1 and session_token <> $2', user.id, token);
          await sql.run('delete from sessions where user_id = $1 and token <> $2', user.id, token);
        }
      });
    } catch (e) {
      if (isUniqueViolation(e)) throw new HttpError(409, DUPLICATE_ACCOUNT_MESSAGE);
      throw e;
    }
    const updated = (await this.auth.findUser(user.id))!;
    if (newEmail) await this.auth.sendEmailChange(updated, newEmail);
    return this.auth.accountDto(updated);
  }

  @Post('email-change/verify')
  @HttpCode(200)
  async verifyEmailChange(@CurrentUser() user: UserRow, @JsonBody() body: any) {
    const code = String(body.code ?? '').trim();
    const c = await this.auth.latestEmailChange(user.id);
    if (!code || !c || c.code_hash !== sha256(code)) throw new HttpError(400, 'Invalid verification code');
    if (c.expires_at <= this.clock()) throw new HttpError(400, 'Verification code has expired; request a new one');
    if (await this.auth.emailTaken(c.new_email, user.id)) throw new HttpError(409, DUPLICATE_ACCOUNT_MESSAGE);
    try {
      await this.db.run('update users set email = $1, updated_at = clock_timestamp() where id = $2', c.new_email, user.id);
    } catch (e) {
      if (isUniqueViolation(e)) throw new HttpError(409, DUPLICATE_ACCOUNT_MESSAGE);
      throw e;
    }
    await this.db.run('update email_changes set invalidated = true where user_id = $1', user.id);
    return this.auth.accountDto((await this.auth.findUser(user.id))!);
  }

  // Same limits as sign-up verification: 1 per minute, 5 per hour.
  @Post('email-change/resend')
  @HttpCode(200)
  async resendEmailChange(@CurrentUser() user: UserRow) {
    const c = await this.auth.latestEmailChange(user.id);
    if (!c) throw new HttpError(400, 'No email change is pending');
    await this.auth.checkResendLimits('email_changes', user.id);
    await this.auth.sendEmailChange(user, c.new_email);
    return this.auth.accountDto(user);
  }

  @Delete('email-change')
  @HttpCode(200)
  async cancelEmailChange(@CurrentUser() user: UserRow) {
    await this.db.run('update email_changes set invalidated = true where user_id = $1', user.id);
    return this.auth.accountDto(user);
  }

  @AllowUnverified()
  @Post('verify')
  @HttpCode(200)
  async verify(@CurrentUser() user: UserRow, @JsonBody() body: any) {
    if (user.email_verified_at) return this.auth.accountDto(user);
    const code = String(body.code ?? '').trim();
    const v = await this.auth.latestVerification(user.id);
    if (!code || !v || v.code_hash !== sha256(code)) throw new HttpError(400, 'Invalid verification code');
    if (v.expires_at <= this.clock()) throw new HttpError(400, 'Verification code has expired; request a new one');
    await this.db.run('update users set email_verified_at = clock_timestamp(), updated_at = clock_timestamp() where id = $1', user.id);
    await this.db.run('update email_verifications set invalidated = true where user_id = $1', user.id);
    return this.auth.accountDto((await this.auth.findUser(user.id))!);
  }

  // Resending is limited to 1 per minute and 5 per hour.
  @AllowUnverified()
  @Post('resend-verification')
  @HttpCode(200)
  async resendVerification(@CurrentUser() user: UserRow) {
    if (user.email_verified_at) throw new HttpError(400, 'Email is already verified');
    await this.auth.checkResendLimits('email_verifications', user.id);
    await this.auth.sendVerification(user);
    return this.auth.accountDto(user);
  }

  // Always answers the same way so the response never reveals whether an account exists.
  @Public()
  @Post('forgot-password')
  @HttpCode(202)
  async forgotPassword(@JsonBody() body: any) {
    const email = String(body.email ?? '').trim();
    const user = email ? await this.db.one<UserRow>('select * from users where lower(email) = lower($1)', email) : undefined;
    if (user && user.email_verified_at) {
      const token = randomBytes(32).toString('hex');
      await this.db.tx(async (sql) => {
        await sql.run('update password_resets set used = true where user_id = $1', user.id);
        await sql.run('insert into password_resets (token_hash, user_id, expires_at) values ($1, $2, $3)',
          sha256(token), user.id, this.clock() + RESET_TTL_MS);
      });
      const link = `${this.appUrl}/reset-password?token=${token}`;
      this.mailer.send({
        to: user.email,
        subject: 'Reset your password',
        text: `Reset your Favorite Order password within 30 minutes: ${link}`,
        link,
        token,
      });
    }
    return { message: RESET_REQUESTED_MESSAGE };
  }

  // A reset link works once; using it signs the account out everywhere.
  @Public()
  @Post('reset-password')
  @HttpCode(204)
  async resetPassword(@JsonBody() body: any) {
    const r = await this.db.one('select * from password_resets where token_hash = $1', sha256(String(body.token ?? '')));
    if (!r || r.used || r.expires_at <= this.clock()) throw new HttpError(400, 'This reset link is invalid or has expired');
    validatePassword(body.password);
    await this.db.tx(async (sql) => {
      await sql.run('update users set password_hash = $1, updated_at = clock_timestamp() where id = $2', hashPassword(body.password), r.user_id);
      await sql.run('update password_resets set used = true where user_id = $1', r.user_id);
      await sql.run('delete from sessions where user_id = $1', r.user_id);
      await sql.run('update refresh_tokens set revoked = true where user_id = $1', r.user_id);
    });
  }
}
