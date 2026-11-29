import { describe, expect, it } from 'vitest';
import { resolveApiBaseUrl } from '@/config';

describe('resolveApiBaseUrl', () => {
  it('removes trailing slashes from the configured URL', () => {
    expect(resolveApiBaseUrl('https://api.example.com///')).toBe('https://api.example.com');
  });

  it('uses localhost when the URL is missing or blank', () => {
    expect(resolveApiBaseUrl(undefined)).toBe('http://localhost:3000');
    expect(resolveApiBaseUrl('  ')).toBe('http://localhost:3000');
  });
});