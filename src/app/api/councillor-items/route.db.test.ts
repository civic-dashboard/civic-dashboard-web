import { GET } from '@/app/api/councillor-items/route';
import { createDB } from '@/database/kyselyDb';
import {
  agendaItem,
  insertAgendaItemRows,
  insertVotesAndContacts,
  rawContact,
  rawVote,
} from '@/database/testDb';
import { NextRequest } from 'next/server';
import { describe, expect, it } from 'vitest';

const db = createDB();

const get = (query: string) =>
  GET(new NextRequest(`http://localhost/api/councillor-items?${query}`));

// Twelve items, so the default page size of 10 leaves two for page 2.
const insertItems = async () => {
  const references = Array.from(
    { length: 12 },
    (_, i) => `2026.CC${String(i + 1).padStart(2, '0')}.1`,
  );
  await insertVotesAndContacts(db, {
    contacts: [rawContact()],
    votes: references.map((agendaItemNumber, i) =>
      rawVote({
        agendaItemNumber,
        motionId: `motion-${i}`,
        dateTime: `2026-01-${String(i + 1).padStart(2, '0')} 10:00 AM`,
      }),
    ),
  });
  await insertAgendaItemRows(
    db,
    references.map((reference, i) =>
      agendaItem({ reference, agendaItemId: i, meetingId: i }),
    ),
  );
  return references;
};

describe('GET /api/councillor-items', () => {
  it('returns the first page of 10 items, newest first, and the total in a header', async () => {
    const references = await insertItems();

    const response = await get('contactSlug=ada-lovelace&term=all');
    const body = (await response.json()) as { agendaItemNumber: string }[];

    expect(response.status).toBe(200);
    expect(response.headers.get('agenda-item-count')).toBe('12');
    expect(body.map((item) => item.agendaItemNumber)).toEqual(
      references.toReversed().slice(0, 10),
    );
  });

  it('returns the remaining items on page 2', async () => {
    const references = await insertItems();

    const response = await get('contactSlug=ada-lovelace&page=2&term=all');
    const body = (await response.json()) as { agendaItemNumber: string }[];

    expect(body.map((item) => item.agendaItemNumber)).toEqual(
      references.slice(0, 2).toReversed(),
    );
    expect(response.headers.get('agenda-item-count')).toBe('12');
  });

  it('accepts the largest page size, 100', async () => {
    await insertItems();

    const response = await get(
      'contactSlug=ada-lovelace&pageSize=100&term=all',
    );

    expect(response.status).toBe(200);
    expect(await response.json()).toHaveLength(12);
  });

  it('returns an empty list and a count of 0 for an unknown councillor', async () => {
    await insertItems();

    const response = await get('contactSlug=nobody&term=all');

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual([]);
    expect(response.headers.get('agenda-item-count')).toBe('0');
  });
});
