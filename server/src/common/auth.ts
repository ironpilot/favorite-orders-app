// Bearer-token authentication. Routes require a signed-in, verified user unless marked
// @Public() (no user needed) or @AllowUnverified() (signed in, email not yet verified).
import {
  CanActivate, createParamDecorator, ExecutionContext, Inject, Injectable, SetMetadata,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { Db } from '../database/db.service';
import { UserRow } from './dto';
import { HttpError } from './http-error';
import { CLOCK, Clock } from './options';

const AUTH_KEY = 'auth';
type AuthMode = 'required' | 'unverified' | 'public';

export const Public = () => SetMetadata(AUTH_KEY, 'public');
export const AllowUnverified = () => SetMetadata(AUTH_KEY, 'unverified');

const bearer = (req: any) => String(req.headers.authorization ?? '').replace(/^Bearer\s+/i, '');

@Injectable()
export class AuthGuard implements CanActivate {
  constructor(private readonly reflector: Reflector, private readonly db: Db, @Inject(CLOCK) private readonly clock: Clock) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const mode = this.reflector.getAllAndOverride<AuthMode>(AUTH_KEY, [context.getHandler(), context.getClass()]) ?? 'required';
    if (mode === 'public') return true;
    const req = context.switchToHttp().getRequest();
    const token = bearer(req);
    const user = token
      ? await this.db.one<UserRow>(
        'select u.* from sessions s join users u on u.id = s.user_id where s.token = $1 and s.expires_at > $2',
        token, this.clock(),
      )
      : undefined;
    if (!user) throw new HttpError(401, 'Not signed in');
    if (mode !== 'unverified' && !user.email_verified_at) throw new HttpError(403, 'Email not verified');
    req.user = user;
    return true;
  }
}

/** The signed-in user row. */
export const CurrentUser = createParamDecorator((_: unknown, ctx: ExecutionContext): UserRow => ctx.switchToHttp().getRequest().user);

/** The bearer token sent with the request ('' when absent). */
export const Token = createParamDecorator((_: unknown, ctx: ExecutionContext): string => bearer(ctx.switchToHttp().getRequest()));

/** The parsed JSON body, or {} when the request has none. */
export const JsonBody = createParamDecorator((_: unknown, ctx: ExecutionContext): any => {
  const body = ctx.switchToHttp().getRequest().body;
  return body && typeof body === 'object' ? body : {};
});
