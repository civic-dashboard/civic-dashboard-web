import {
  AgendaItemSearchResponse,
  GET,
} from '@/app/api/agenda-item/search/route';
import { createDB } from '@/database/kyselyDb';
import { agendaItem, insertAgendaItemRows } from '@/database/testDb';
import { NextRequest } from 'next/server';
import { describe, expect, it } from 'vitest';

const db = createDB();

const get = async (query: string) => {
  const response = await GET(
    new NextRequest(`http://localhost/api/agenda-item/search?${query}`),
  );
  const body = (await response.json()) as AgendaItemSearchResponse;
  return {
    status: response.status,
    body,
    totalCount: Number(body.totalCount),
    references: body.results.map((item) => item.reference),
  };
};

const insertItems = () =>
  insertAgendaItemRows(db, [
    agendaItem({
      reference: '2026.CC1.1',
      agendaItemId: 1,
      meetingDate: Date.UTC(2026, 0, 15),
      agendaItemTitle: 'Bike lanes on Bloor Street',
    }),
    agendaItem({
      reference: '2026.EX1.2',
      agendaItemId: 2,
      decisionBodyId: 2560,
      meetingDate: Date.UTC(2026, 1, 10),
      agendaItemTitle: 'Affordable housing plan',
    }),
    agendaItem({
      reference: '2022.CC50.3',
      agendaItemId: 3,
      termId: 7,
      meetingDate: Date.UTC(2022, 6, 1),
      agendaItemTitle: 'Dog off-leash area',
    }),
  ]);

describe('GET /api/agenda-item/search', () => {
  it('returns every item on page 0, oldest first, by default', async () => {
    await insertItems();

    const result = await get('');

    expect(result.status).toBe(200);
    expect(result.body).toMatchObject({ page: 0, pageSize: 10 });
    expect(result.totalCount).toBe(3);
    expect(result.references).toEqual([
      '2022.CC50.3',
      '2026.CC1.1',
      '2026.EX1.2',
    ]);
  });

  it.each([
    ['textQuery=housing', ['2026.EX1.2']],
    ['tags=bikes,dogs', ['2022.CC50.3', '2026.CC1.1']],
    ['decisionBodyIds=2560', ['2026.EX1.2']],
    ['termId=7', ['2022.CC50.3']],
    [`minimumDate=${Date.UTC(2026, 0, 15)}`, ['2026.CC1.1', '2026.EX1.2']],
    [`maximumDate=${Date.UTC(2026, 0, 15)}`, ['2022.CC50.3', '2026.CC1.1']],
    ['sortDirection=descending', ['2026.EX1.2', '2026.CC1.1', '2022.CC50.3']],
    ['page=1&pageSize=2', ['2026.EX1.2']],
  ])('passes %s through to the search', async (query, references) => {
    await insertItems();

    const result = await get(query);

    expect(result.status).toBe(200);
    expect(result.references).toEqual(references);
  });

  it('keeps the total count when the page is past the end', async () => {
    await insertItems();

    const result = await get('page=9');

    expect(result.status).toBe(200);
    expect(result.totalCount).toBe(3);
    expect(result.references).toEqual([]);
  });

  it('returns an empty result when nothing matches', async () => {
    await insertItems();

    const result = await get('textQuery=zzzznomatch');

    expect(result.status).toBe(200);
    expect(result.totalCount).toBe(0);
    expect(result.references).toEqual([]);
  });

  it('returns an empty result on an empty database', async () => {
    const result = await get('');

    expect(result.status).toBe(200);
    expect(result.totalCount).toBe(0);
    expect(result.references).toEqual([]);
  });
});
