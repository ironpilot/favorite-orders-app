// TypeORM entities mirroring the schema created by the migrations (synchronize is off;
// constraints such as partial/expression indexes and triggers live in the migrations).
import { Column, Entity, PrimaryColumn } from 'typeorm';

// Millisecond epoch values are stored as bigint and exposed as numbers.
const bigintMs = { from: (v: string | null) => (v === null ? null : Number(v)), to: (v: number | null) => v };

@Entity('users')
export class UserEntity {
  @PrimaryColumn('text') id: string;
  @Column('text') email: string;
  @Column('text', { nullable: true }) phone: string | null;
  @Column('text', { name: 'display_name', default: '' }) displayName: string;
  @Column('text', { name: 'password_hash' }) passwordHash: string;
  @Column('timestamptz', { name: 'email_verified_at', nullable: true }) emailVerifiedAt: Date | null;
  @Column('timestamptz', { name: 'created_at' }) createdAt: Date;
  @Column('timestamptz', { name: 'updated_at' }) updatedAt: Date;
}

@Entity('sessions')
export class SessionEntity {
  @PrimaryColumn('text') token: string;
  @Column('text', { name: 'user_id' }) userId: string;
  @Column('timestamptz', { name: 'created_at' }) createdAt: Date;
  @Column('bigint', { name: 'expires_at', nullable: true, transformer: bigintMs }) expiresAt: number | null;
}

@Entity('refresh_tokens')
export class RefreshTokenEntity {
  @PrimaryColumn('text', { name: 'token_hash' }) tokenHash: string;
  @Column('text', { name: 'user_id' }) userId: string;
  @Column('text', { name: 'session_token' }) sessionToken: string;
  @Column('bigint', { name: 'expires_at', transformer: bigintMs }) expiresAt: number;
  @Column('boolean', { default: false }) revoked: boolean;
  @Column('boolean', { default: false }) rotated: boolean;
}

@Entity('email_changes')
export class EmailChangeEntity {
  @PrimaryColumn('text') id: string;
  @Column('text', { name: 'user_id' }) userId: string;
  @Column('text', { name: 'new_email' }) newEmail: string;
  @Column('text', { name: 'code_hash' }) codeHash: string;
  @Column('bigint', { name: 'expires_at', transformer: bigintMs }) expiresAt: number;
  @Column('bigint', { name: 'created_at', transformer: bigintMs }) createdAt: number;
  @Column('boolean', { default: false }) invalidated: boolean;
}

@Entity('email_verifications')
export class EmailVerificationEntity {
  @PrimaryColumn('text') id: string;
  @Column('text', { name: 'user_id' }) userId: string;
  @Column('text', { name: 'code_hash' }) codeHash: string;
  @Column('bigint', { name: 'expires_at', transformer: bigintMs }) expiresAt: number;
  @Column('bigint', { name: 'created_at', transformer: bigintMs }) createdAt: number;
  @Column('boolean', { default: false }) invalidated: boolean;
}

@Entity('password_resets')
export class PasswordResetEntity {
  @PrimaryColumn('text', { name: 'token_hash' }) tokenHash: string;
  @Column('text', { name: 'user_id' }) userId: string;
  @Column('bigint', { name: 'expires_at', transformer: bigintMs }) expiresAt: number;
  @Column('boolean', { default: false }) used: boolean;
}

@Entity('restaurants')
export class RestaurantEntity {
  @PrimaryColumn('text') id: string;
  @Column('text', { name: 'owner_id', nullable: true }) ownerId: string | null;
  @Column('text') name: string;
  @Column('timestamptz', { name: 'created_at' }) createdAt: Date;
  @Column('timestamptz', { name: 'updated_at' }) updatedAt: Date;
}

@Entity('orders')
export class OrderEntity {
  @PrimaryColumn('text') id: string;
  @Column('text', { name: 'owner_id' }) ownerId: string;
  @Column('text', { name: 'restaurant_id' }) restaurantId: string;
  @Column('text', { default: '' }) title: string;
  @Column('text', { nullable: true }) notes: string | null;
  @Column('boolean', { name: 'is_default', default: false }) isDefault: boolean;
  @Column('timestamptz', { name: 'created_at' }) createdAt: Date;
  @Column('timestamptz', { name: 'updated_at' }) updatedAt: Date;
}

@Entity('order_items')
export class OrderItemEntity {
  @PrimaryColumn('text') id: string;
  @Column('text', { name: 'order_id' }) orderId: string;
  @Column('integer') position: number;
  @Column('text') name: string;
  @Column('integer', { default: 1 }) quantity: number;
}

@Entity('order_item_customizations')
export class OrderItemCustomizationEntity {
  @PrimaryColumn('text') id: string;
  @Column('text', { name: 'item_id' }) itemId: string;
  @Column('integer') position: number;
  @Column('text') kind: 'remove' | 'add' | 'substitute';
  @Column('text') ingredient: string;
  @Column('text', { name: 'instead_of', nullable: true }) insteadOf: string | null;
}

@Entity('friendships')
export class FriendshipEntity {
  @PrimaryColumn('text') id: string;
  @Column('text', { name: 'requester_id' }) requesterId: string;
  @Column('text', { name: 'addressee_id' }) addresseeId: string;
  @Column('text', { default: 'pending' }) status: 'pending' | 'accepted';
  @Column('timestamptz', { name: 'created_at' }) createdAt: Date;
  @Column('timestamptz', { name: 'updated_at' }) updatedAt: Date;
}

@Entity('order_shares')
export class OrderShareEntity {
  @PrimaryColumn('text') id: string;
  @Column('text', { name: 'order_id' }) orderId: string;
  @Column('text', { name: 'shared_by' }) sharedBy: string;
  @Column('text', { name: 'shared_with' }) sharedWith: string;
  @Column('timestamptz', { name: 'created_at' }) createdAt: Date;
  @Column('text', { name: 'link_id', nullable: true }) linkId: string | null;
}

@Entity('share_links')
export class ShareLinkEntity {
  @PrimaryColumn('text') id: string;
  @Column('text', { name: 'order_id' }) orderId: string;
  @Column('text', { name: 'owner_id' }) ownerId: string;
  @Column('text', { name: 'token_hash' }) tokenHash: string;
  @Column('bigint', { name: 'expires_at', nullable: true, transformer: bigintMs }) expiresAt: number | null;
  @Column('boolean', { default: false }) disabled: boolean;
  @Column('timestamptz', { name: 'created_at' }) createdAt: Date;
}

@Entity('share_link_opens')
export class ShareLinkOpenEntity {
  @PrimaryColumn('text', { name: 'link_id' }) linkId: string;
  @PrimaryColumn('text', { name: 'user_id' }) userId: string;
  @Column('timestamptz', { name: 'opened_at' }) openedAt: Date;
  @Column('boolean', { default: false }) revoked: boolean;
}

@Entity('toppings')
export class ToppingEntity {
  @PrimaryColumn('text') id: string;
  @Column('text') name: string;
}

export const ENTITIES = [
  UserEntity, SessionEntity, RefreshTokenEntity, EmailChangeEntity, EmailVerificationEntity, PasswordResetEntity,
  RestaurantEntity, OrderEntity, OrderItemEntity, OrderItemCustomizationEntity, FriendshipEntity,
  OrderShareEntity, ShareLinkEntity, ShareLinkOpenEntity, ToppingEntity,
];
