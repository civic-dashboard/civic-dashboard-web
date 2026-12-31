import { NextRequest } from 'next/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { GET } from '@/app/api/councillor-items/route';
import { getCouncillorItemsPaginated } from '@/logic/councillorItems';

vi.mock('@/logic/councillorItems', () => ({
  getCouncillorItemsPaginated: vi.fn(),
}));

const getItems = vi.mocked(getCouncillorItemsPaginated);

const get = (query: string) =>
  GET(new NextRequest(`http://localhost/api/councillor-items?${query}`));

describe('GET /api/councillor-items', () => {
  beforeEach(() => {
    getItems.mockReset();
    getItems.mockResolvedValue([[], 0]);
  });

  afterEach(() => {
    vi.restoreAllMocks();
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
    ['contactSlug=x&term=', /^Invalid term:/],
    ['contactSlug=x&term=2018-2022', /^Invalid term:/],
    ['page=1', /^Missing required parameter: contactSlug$/],
    ['contactSlug=', /^Missing required parameter: contactSlug$/],
  ])('returns 422 for %s', async (query, message) => {
    const response = await get(query);
    const body = (await response.json()) as { error: string };

    expect(response.status).toBe(422);
    expect(body.error).toMatch(message);
    expect(getItems).not.toHaveBeenCalled();
  });

  it('returns the items and their count when the query succeeds', async () => {
    const items = [{ agendaItemId: 1 }] as unknown as Awaited<
      ReturnType<typeof getCouncillorItemsPaginated>
    >[0];
    getItems.mockResolvedValue([items, 42]);

    const response = await get('contactSlug=jane-doe&page=2&pageSize=5');

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual(items);
    expect(response.headers.get('agenda-item-count')).toBe('42');
    expect(getItems).toHaveBeenCalledWith('jane-doe', 2, 5, '2026-2030');
  });

  it('uses page 1, page size 10 and the current term when they are not given', async () => {
    await get('contactSlug=jane-doe');

    expect(getItems).toHaveBeenCalledWith('jane-doe', 1, 10, '2026-2030');
  });

  it('passes the term through', async () => {
    await get('contactSlug=jane-doe&term=2022-2026');

    expect(getItems).toHaveBeenCalledWith('jane-doe', 1, 10, '2022-2026');
  });

  describe('when the query fails', () => {
    const internalMessage =
      'No value for "DATABASE_URL" or "HYPERDRIVE" provided';

    it.each([
      ['an Error', new Error(internalMessage)],
      ['a string', internalMessage],
      ['undefined', undefined],
      ['null', null],
    ])(
      'returns a fixed 500 message and logs the error when it throws %s',
      async (_label, thrown) => {
        const consoleError = vi
          .spyOn(console, 'error')
          .mockImplementation(() => {});
        getItems.mockRejectedValue(thrown);

        const response = await get('contactSlug=x');
        const text = await response.text();

        expect(response.status).toBe(500);
        expect(JSON.parse(text)).toEqual({
          error: 'Failed to fetch councillor items',
        });
        expect(text).not.toContain('DATABASE_URL');
        expect(text).not.toContain('HYPERDRIVE');
        expect(consoleError).toHaveBeenCalledWith(
          'Error fetching councillor items:',
          thrown,
        );
      },
    );
  });
});
