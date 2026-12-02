import { NextRequest } from 'next/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { GET } from '@/app/api/councillor-items/route';

const get = (query: string) =>
  GET(new NextRequest(`http://localhost/api/councillor-items?${query}`));

describe('GET /api/councillor-items', () => {
  beforeEach(() => {
    vi.stubEnv('DATABASE_URL', '');
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it.each([
    ['contactSlug=x&page=0', /^Invalid page:/],
    ['contactSlug=x&page=-1', /^Invalid page:/],
    ['contactSlug=x&page=abc', /^Invalid page: abc/],
    ['contactSlug=x&page=1abc', /^Invalid page: 1abc/],
    ['contactSlug=x&pageSize=0', /^Invalid page size:/],
    ['contactSlug=x&pageSize=101', /^Invalid page size:/],
    ['contactSlug=x&pageSize=abc', /^Invalid page size: abc/],
    ['contactSlug=x&pageSize=1.5', /^Invalid page size: 1\.5/],
    ['page=1', /^Missing required parameter: contactSlug$/],
    ['contactSlug=', /^Missing required parameter: contactSlug$/],
  ])('returns 422 for %s', async (query, message) => {
    const response = await get(query);
    const body = (await response.json()) as { error: string };

    expect(response.status).toBe(422);
    expect(body.error).toMatch(message);
  });

  it('returns a JSON error when the query fails', async () => {
    // No database is configured, so the query throws.
    const response = await get('contactSlug=x');
    const body = (await response.json()) as { error: string };

    expect(response.status).toBe(500);
    expect(body.error).toEqual(expect.any(String));
  });
});
