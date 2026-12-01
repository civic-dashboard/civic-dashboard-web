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
    ['page=abc', /^Invalid page:/],
    ['pageSize=0', /^Invalid page size:/],
    ['pageSize=101', /^Invalid page size:/],
    ['pageSize=abc', /^Invalid page size:/],
    ['sortBy=bogus', /^Invalid sort by:/],
    ['sortDirection=bogus', /^Invalid sort direction:/],
    ['decisionBodyIds=1,abc', /^Invalid decision body:/],
    ['termId=abc', /^Invalid term:/],
    ['tags=notATag', /^Invalid tags: notATag/],
    ['minimumDate=abc', /^Invalid minimumDate:/],
    ['maximumDate=abc', /^Invalid maximumDate:/],
  ])('returns 422 for %s', async (query, message) => {
    const response = await get(query);
    const body = (await response.json()) as { error: string };

    expect(response.status).toBe(422);
    expect(body.error).toMatch(message);
  });
});
