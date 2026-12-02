import { NextRequest } from 'next/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { GET } from '@/app/api/agenda-item/search/route';

const get = (query: string) =>
  GET(new NextRequest(`http://localhost/api/agenda-item/search?${query}`));

describe('GET /api/agenda-item/search', () => {
  beforeEach(() => {
    vi.stubEnv('DATABASE_URL', '');
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it.each([
    ['page=-1', /^Invalid page:/],
    ['page=abc', /^Invalid page: abc/],
    ['page=1abc', /^Invalid page: 1abc/],
    ['pageSize=0', /^Invalid page size:/],
    ['pageSize=101', /^Invalid page size:/],
    ['pageSize=abc', /^Invalid page size: abc/],
    ['pageSize=1.5', /^Invalid page size: 1\.5/],
    ['sortBy=bogus', /^Invalid sort by:/],
    ['sortDirection=bogus', /^Invalid sort direction:/],
    ['decisionBodyIds=1,abc', /^Invalid decision body: abc/],
    ['decisionBodyIds=1,2a', /^Invalid decision body: 2a/],
    ['termId=abc', /^Invalid term:/],
    ['tags=notATag', /^Invalid tags: notATag/],
    ['tags=toString', /^Invalid tags: toString/],
    ['tags=constructor', /^Invalid tags: constructor/],
    ['minimumDate=abc', /^Invalid minimumDate:/],
    ['minimumDate=2026-01-01', /^Invalid minimumDate: 2026-01-01/],
    ['maximumDate=abc', /^Invalid maximumDate:/],
  ])('returns 422 for %s', async (query, message) => {
    const response = await get(query);
    const body = (await response.json()) as { error: string };

    expect(response.status).toBe(422);
    expect(body.error).toMatch(message);
  });

  // No database is configured, so a request that passes validation fails at
  // the query with a 500. A 500 here means the input was accepted.
  it.each([
    'tags=',
    'decisionBodyIds=',
    'page=0&pageSize=10&tags=housing&decisionBodyIds=2962&minimumDate=1767225600000',
  ])('accepts %s', async (query) => {
    const response = await get(query);

    expect(response.status).toBe(500);
  });
});
