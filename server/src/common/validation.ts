import { LIMITS } from './constants';
import { HttpError } from './http-error';

export const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const CUSTOMIZATION_KINDS = ['remove', 'add', 'substitute'];

export interface Customization {
  kind: 'remove' | 'add' | 'substitute';
  ingredient: string;
  insteadOf?: string;
}

export interface Item {
  name: string;
  quantity: number;
  customizations: Customization[];
}

// Phone numbers are stored digits-only with an optional leading +, so formatting differences still collide.
export function normalizePhone(value: unknown): string {
  if (typeof value !== 'string' || !value.trim()) throw new HttpError(400, 'Phone is required');
  const phone = value.trim().replace(/[\s().-]/g, '');
  if (!/^\+?\d{7,15}$/.test(phone)) throw new HttpError(400, 'Enter a valid phone number');
  return phone;
}

export function validatePassword(password: unknown): asserts password is string {
  if (typeof password !== 'string' || !password) throw new HttpError(400, 'Password is required');
  if (password.length < 8 || !/[A-Za-z]/.test(password) || !/\d/.test(password)) {
    throw new HttpError(400, 'Password must be at least 8 characters and contain letters and numbers');
  }
}

export function requireText(value: unknown, field: string, max?: number): string {
  if (typeof value !== 'string' || !value.trim()) throw new HttpError(400, `${field} is required`);
  const text = value.trim();
  if (max && text.length > max) throw new HttpError(400, `${field} must be at most ${max} characters`);
  return text;
}

export function optionalText(value: unknown, field: string, max: number): string | null {
  if (value === undefined || value === null) return null;
  if (typeof value !== 'string') throw new HttpError(400, `${field} must be text`);
  const text = value.trim();
  if (text.length > max) throw new HttpError(400, `${field} must be at most ${max} characters`);
  return text || null;
}

// Validates and normalizes an order's items. An order needs at least one item;
// quantity defaults to 1 and must be a whole number of at least 1.
export function parseItems(items: unknown): Item[] {
  if (!Array.isArray(items) || items.length === 0) throw new HttpError(400, 'An order needs at least one item');
  return items.map((item: any, i) => {
    if (!item || typeof item !== 'object') throw new HttpError(400, `items[${i}] is invalid`);
    const name = requireText(item.name, `items[${i}].name`, LIMITS.itemName);
    const quantity = item.quantity === undefined || item.quantity === null ? 1 : item.quantity;
    if (!Number.isInteger(quantity) || quantity < 1) {
      throw new HttpError(400, `items[${i}].quantity must be a whole number of at least 1`);
    }
    const custom = item.customizations ?? [];
    if (!Array.isArray(custom)) throw new HttpError(400, `items[${i}].customizations must be a list`);
    const customizations = custom.map((c: any, j: number) => {
      const field = `items[${i}].customizations[${j}]`;
      if (!c || !CUSTOMIZATION_KINDS.includes(c.kind)) {
        throw new HttpError(400, `${field}.kind must be one of ${CUSTOMIZATION_KINDS.join(', ')}`);
      }
      const result: Customization = { kind: c.kind, ingredient: requireText(c.ingredient, `${field}.ingredient`, LIMITS.ingredient) };
      if (c.kind === 'substitute') result.insteadOf = requireText(c.insteadOf, `${field}.insteadOf`, LIMITS.ingredient);
      return result;
    });
    return { name, quantity, customizations };
  });
}
