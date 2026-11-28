export const VERIFICATION_TTL_MS = 15 * 60 * 1000;
export const RESET_TTL_MS = 30 * 60 * 1000;
export const ACCESS_TTL_MS = 60 * 60 * 1000;
export const REFRESH_TTL_MS = 14 * 24 * 60 * 60 * 1000;
export const REFRESH_INVALID_MESSAGE = 'Session expired; please sign in again';
export const RESEND_PER_MINUTE = 1;
export const RESEND_PER_HOUR = 5;
export const RESET_REQUESTED_MESSAGE = 'If an account exists for this email, a reset link has been sent';
export const LINK_INVALID_MESSAGE = 'This link is no longer valid';
export const DUPLICATE_ACCOUNT_MESSAGE =
  'An account is already registered with this email or phone number. Try signing in instead.';
export const LIMITS = { restaurantName: 100, title: 100, itemName: 100, ingredient: 60, notes: 1000 };
