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
    ['contactSlug=x&page=abc', /^Invalid page:/],
    ['contactSlug=x&pageSize=0', /^Invalid page size:/],
    ['contactSlug=x&pageSize=101', /^Invalid page size:/],
    ['contactSlug=x&pageSize=abc', /^Invalid page size:/],
    ['contactSlug=x&term=', /^Invalid term:/],
    ['contactSlug=x&term=2018-2022', /^Invalid term:/],
    ['page=1', /contact slug/],
    ['contactSlug=', /contact slug/],
  ])('returns 422 for %s', async (query, message) => {
    const response = await get(query);
    const body = (await response.json()) as { error: string };

    expect(response.status).toBe(422);
    expect(body.error).toMatch(message);
  });
});
