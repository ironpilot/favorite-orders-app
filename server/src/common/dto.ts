// Response shapes shared across modules. Rows use database column names.
import type { Item } from './validation';

export interface UserRow {
  id: string;
  email: string;
  phone: string | null;
  display_name: string;
  password_hash: string;
  email_verified_at: Date | null;
}

export function publicUser(u: { id: string; email: string; phone: string | null; display_name: string }) {
  return { id: u.id, email: u.email, phone: u.phone, displayName: u.display_name };
}

export function restaurantDto(r: any) {
  return { id: r.id, name: r.name, adminOwned: r.owner_id === null, updatedAt: r.updated_at };
}

export function orderDto(o: any, items: Item[] | undefined) {
  return {
    id: o.id,
    ownerId: o.owner_id,
    restaurantId: o.restaurant_id,
    title: o.title,
    items,
    notes: o.notes,
    isDefault: o.is_default === true,
    createdAt: o.created_at,
    updatedAt: o.updated_at,
  };
}
