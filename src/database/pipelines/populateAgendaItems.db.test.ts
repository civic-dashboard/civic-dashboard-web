import { fetchAgendaItems } from '@/api/agendaItem';
import { createDB } from '@/database/kyselyDb';
import { populateAgendaItems } from '@/database/pipelines/populateAgendaItems';
import { agendaItem } from '@/database/testDb';
import { afterEach, describe, expect, it, vi } from 'vitest';

// Stub only the call to the city's API. The database writes are real.
vi.mock('@/api/agendaItem', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/api/agendaItem')>()),
  fetchAgendaItems: vi.fn(),
}));
const fetchItems = vi.mocked(fetchAgendaItems);

const db = createDB();

afterEach(() => {
  fetchItems.mockReset();
});

const january = {
  start: new Date(Date.UTC(2026, 0, 1)),
  end: new Date(Date.UTC(2026, 0, 31)),
};

const considerations = () =>
  db
    .selectFrom('RawAgendaItemConsiderations')
    .select(['reference', 'agendaItemId', 'agendaItemTitle'])
    .orderBy('reference')
    .execute();

const subjectTermSlugs = async () =>
  (
    await db
      .selectFrom('AgendaItemSubjectTerms')
      .select(['agendaItemId', 'subjectTermSlug'])
      .orderBy('agendaItemId')
      .orderBy('subjectTermSlug')
      .execute()
  ).map((row) => `${row.agendaItemId} ${row.subjectTermSlug}`);

const categories = async () =>
  (
    await db
      .selectFrom('AgendaItemCategories')
      .select(['agendaItemId', 'category'])
      .orderBy('agendaItemId')
      .orderBy('category')
      .execute()
  ).map((row) => `${row.agendaItemId} ${row.category}`);

describe('populateAgendaItems', () => {
  it('stores the fetched items with their subject terms and categories', async () => {
    fetchItems.mockResolvedValueOnce([
      agendaItem({ agendaItemId: 1, subjectTerms: 'housing; cycling' }),
      agendaItem({
        reference: '2026.CC1.2',
        agendaItemId: 2,
        subjectTerms: 'parks',
      }),
    ]);

    await populateAgendaItems(db, january.start, january.end);

    expect(fetchItems).toHaveBeenCalledExactlyOnceWith(january);
    expect(await considerations()).toMatchObject([
      { reference: '2026.CC1.1' },
      { reference: '2026.CC1.2' },
    ]);
    expect(await subjectTermSlugs()).toEqual([
      '1 cycling',
      '1 housing',
      '2 parks',
    ]);
    expect(await categories()).toEqual(['1 bikes', '1 housing', '2 parks']);
  });

  it('updates items on a second run instead of adding duplicates', async () => {
    fetchItems.mockResolvedValueOnce([
      agendaItem({ agendaItemTitle: 'Before', subjectTerms: 'housing' }),
    ]);
    await populateAgendaItems(db, january.start, january.end);

    fetchItems.mockResolvedValueOnce([
      agendaItem({ agendaItemTitle: 'After', subjectTerms: 'housing' }),
    ]);
    await populateAgendaItems(db, january.start, january.end);

    expect(await considerations()).toEqual([
      { reference: '2026.CC1.1', agendaItemId: 1, agendaItemTitle: 'After' },
    ]);
    expect(await subjectTermSlugs()).toEqual(['1 housing']);
    expect(await categories()).toEqual(['1 housing']);
  });

  it('stores an item without subject terms, and no terms for it', async () => {
    fetchItems.mockResolvedValueOnce([agendaItem({ subjectTerms: '' })]);

    await populateAgendaItems(db, january.start, january.end);

    expect(await considerations()).toHaveLength(1);
    expect(await subjectTermSlugs()).toEqual([]);
    expect(await categories()).toEqual([]);
  });

  it('stores nothing when the city returns no items', async () => {
    fetchItems.mockResolvedValueOnce([]);

    await populateAgendaItems(db, january.start, january.end);

    expect(await considerations()).toEqual([]);
  });

  it('fetches one month at a time and stops at the end date', async () => {
    fetchItems
      .mockResolvedValueOnce([agendaItem({ reference: '2026.CC1.1' })])
      .mockResolvedValueOnce([
        agendaItem({ reference: '2026.CC2.1', agendaItemId: 2 }),
      ]);
    const start = new Date(2026, 0, 1);
    const end = new Date(2026, 1, 15);

    await populateAgendaItems(db, start, end);

    expect(fetchItems.mock.calls).toEqual([
      [{ start, end: new Date(2026, 1, 1) }],
      [{ start: new Date(2026, 1, 1), end }],
    ]);
    expect(await considerations()).toMatchObject([
      { reference: '2026.CC1.1' },
      { reference: '2026.CC2.1' },
    ]);
  });
});
