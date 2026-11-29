const DEFAULT_API_BASE_URL = 'http://localhost:3000';

export function resolveApiBaseUrl(value: string | undefined): string {
  return (value?.trim() || DEFAULT_API_BASE_URL).replace(/\/+$/, '');
}

export const config = {
  apiBaseUrl: resolveApiBaseUrl(import.meta.env.VITE_API_URL),
};