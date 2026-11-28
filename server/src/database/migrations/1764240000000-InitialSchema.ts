// PostgreSQL schema for Favorite Order App (ported from the SQLite schema).
// Orders are private by default; sharing requires an accepted friendship and an explicit share record.
// Millisecond epoch columns (expires_at, created_at on code tables) are bigint; other timestamps are timestamptz.
import { MigrationInterface, QueryRunner } from 'typeorm';

export class InitialSchema1764240000000 implements MigrationInterface {
  name = 'InitialSchema1764240000000';

  async up(q: QueryRunner): Promise<void> {
    await q.query(`
create table users (
  id text primary key,
  email text not null,
  phone text,
  display_name text not null default '',
  password_hash text not null,
  email_verified_at timestamptz,
  created_at timestamptz not null default clock_timestamp(),
  updated_at timestamptz not null default clock_timestamp()
);
-- Emails are unique regardless of case.
create unique index users_email_unique on users (lower(email));
-- Phone is required at sign-up and unique per account (older rows may have no phone).
create unique index users_phone_unique on users (phone) where phone is not null;

-- Access tokens (expires_at in ms, 1 hour). Rows without an expiry predate access-token lifetimes and are rejected.
create table sessions (
  token text primary key,
  user_id text not null references users (id) on delete cascade,
  created_at timestamptz not null default clock_timestamp(),
  expires_at bigint
);
create index sessions_user_idx on sessions (user_id);

-- Refresh tokens (stored hashed), 14 days, tied to the session they were issued with.
-- Revoked on sign-out and password reset; rotated on each POST /api/auth/refresh (reuse is rejected).
create table refresh_tokens (
  token_hash text primary key,
  user_id text not null references users (id) on delete cascade,
  session_token text not null,
  expires_at bigint not null,
  revoked boolean not null default false,
  rotated boolean not null default false
);
create index refresh_tokens_user_idx on refresh_tokens (user_id);
create index refresh_tokens_session_idx on refresh_tokens (session_token);

-- Pending email changes: the new address is verified with a code; the old one stays active until then.
create table email_changes (
  id text primary key,
  user_id text not null references users (id) on delete cascade,
  new_email text not null,
  code_hash text not null,
  expires_at bigint not null,
  created_at bigint not null,
  invalidated boolean not null default false
);
create index email_changes_user_idx on email_changes (user_id);

-- Email verification codes (stored hashed). A newer code invalidates older ones; rows also drive resend limits.
create table email_verifications (
  id text primary key,
  user_id text not null references users (id) on delete cascade,
  code_hash text not null,
  expires_at bigint not null,
  created_at bigint not null,
  invalidated boolean not null default false
);
create index email_verifications_user_idx on email_verifications (user_id);

-- Password reset links (token stored hashed), single use and time-limited.
create table password_resets (
  token_hash text primary key,
  user_id text not null references users (id) on delete cascade,
  expires_at bigint not null,
  used boolean not null default false
);
create index password_resets_user_idx on password_resets (user_id);

-- Restaurants are free text and persist independently of their orders.
-- A null owner_id marks an administrator-owned restaurant (read-only for users, shared by everyone).
create table restaurants (
  id text primary key,
  owner_id text references users (id) on delete cascade,
  name text not null check (length(trim(name)) > 0),
  created_at timestamptz not null default clock_timestamp(),
  updated_at timestamptz not null default clock_timestamp()
);
create index restaurants_owner_idx on restaurants (owner_id);

create table orders (
  id text primary key,
  owner_id text not null references users (id) on delete cascade,
  restaurant_id text not null references restaurants (id) on delete cascade,
  title text not null default '',
  notes text,
  is_default boolean not null default false,
  created_at timestamptz not null default clock_timestamp(),
  updated_at timestamptz not null default clock_timestamp()
);
create index orders_restaurant_idx on orders (restaurant_id);
create index orders_owner_idx on orders (owner_id);
-- At most one default order per user per restaurant (administrator-owned restaurants are shared).
create unique index orders_one_default_per_owner on orders (restaurant_id, owner_id) where is_default;

-- Each order has one or more items; quantity is at least 1.
create table order_items (
  id text primary key,
  order_id text not null references orders (id) on delete cascade,
  position integer not null,
  name text not null check (length(trim(name)) > 0),
  quantity integer not null default 1 check (quantity >= 1)
);
create index order_items_order_idx on order_items (order_id);

-- Per-item customizations: remove an ingredient, add one, or substitute one for another (insteadOf).
create table order_item_customizations (
  id text primary key,
  item_id text not null references order_items (id) on delete cascade,
  position integer not null,
  kind text not null check (kind in ('remove', 'add', 'substitute')),
  ingredient text not null check (length(trim(ingredient)) > 0),
  instead_of text,
  check (kind <> 'substitute' or length(trim(coalesce(instead_of, ''))) > 0)
);
create index order_item_customizations_item_idx on order_item_customizations (item_id);

-- Bump the restaurant's updated_at whenever its orders change (drives "recently updated" sort).
create function orders_touch_restaurant() returns trigger language plpgsql as $$
begin
  if tg_op = 'DELETE' then
    update restaurants set updated_at = clock_timestamp() where id = old.restaurant_id;
  else
    update restaurants set updated_at = clock_timestamp() where id = new.restaurant_id;
  end if;
  return null;
end;
$$;
create trigger orders_touch after insert or update or delete on orders
  for each row execute function orders_touch_restaurant();

create table friendships (
  id text primary key,
  requester_id text not null references users (id) on delete cascade,
  addressee_id text not null references users (id) on delete cascade,
  status text not null default 'pending' check (status in ('pending', 'accepted')),
  created_at timestamptz not null default clock_timestamp(),
  updated_at timestamptz not null default clock_timestamp(),
  check (requester_id <> addressee_id)
);
create unique index friendships_pair_unique
  on friendships (least(requester_id, addressee_id), greatest(requester_id, addressee_id));

-- Reusable share links (token stored hashed). expires_at null means no expiry; disabled links stop working.
create table share_links (
  id text primary key,
  order_id text not null references orders (id) on delete cascade,
  owner_id text not null references users (id) on delete cascade,
  token_hash text not null unique,
  expires_at bigint,
  disabled boolean not null default false,
  created_at timestamptz not null default clock_timestamp()
);
create index share_links_order_idx on share_links (order_id);

-- Shares granted by opening a link remember the link (null for direct friend shares).
create table order_shares (
  id text primary key,
  order_id text not null references orders (id) on delete cascade,
  shared_by text not null references users (id) on delete cascade,
  shared_with text not null references users (id) on delete cascade,
  created_at timestamptz not null default clock_timestamp(),
  link_id text,
  unique (order_id, shared_with)
);
create index order_shares_shared_with_idx on order_shares (shared_with);

-- Everyone who opened a link. A revoked opener cannot regain access through the same link.
create table share_link_opens (
  link_id text not null references share_links (id) on delete cascade,
  user_id text not null references users (id) on delete cascade,
  opened_at timestamptz not null default clock_timestamp(),
  revoked boolean not null default false,
  primary key (link_id, user_id)
);

-- Common toppings offered as customization auto-fill; maintained by the administrator outside the app.
create table toppings (
  id text primary key,
  name text not null check (length(trim(name)) > 0)
);
create unique index toppings_name_unique on toppings (lower(name));
`);
  }

  async down(q: QueryRunner): Promise<void> {
    await q.query(`
drop table if exists toppings, share_link_opens, order_shares, share_links, friendships,
  order_item_customizations, order_items, orders, restaurants, password_resets,
  email_verifications, email_changes, refresh_tokens, sessions, users cascade;
drop function if exists orders_touch_restaurant();
`);
  }
}
