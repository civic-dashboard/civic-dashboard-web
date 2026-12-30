import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { emptyFilters } from '@/app/labs/categories/filters';
import { TagEnum } from '@/constants/tags';
import { createDB } from '@/database/kyselyDb';
import { searchAgendaItems } from '@/database/queries/agendaItems';
import {
  getLabCategoryTerms,
  getLabCounts,
  getLabFilterOptions,
  getLabItems,
} from '@/database/queries/categoryLab';
import { agendaItem, insertAgendaItemRows } from '@/database/testDb';
import { CategoryLabFilters, NO_CATEGORY } from '@/logic/categoryLab';

const db = createDB();

const tagCategory = (tagSlug: string, category: string) => ({
  category,
  tagRaw: tagSlug,
  tagNormalized: tagSlug,
  tagSlug,
});

const insertTerms = (agendaItemId: number, terms: string[]) =>
  db
    .insertInto('AgendaItemSubjectTerms')
    .values(
      terms.map((term) => ({
        agendaItemId,
        subjectTermRaw: term.replaceAll('-', ' '),
        subjectTermNormalized: term.replaceAll('-', ' '),
        subjectTermSlug: term,
      })),
    )
    .execute();

const insertCategories = (agendaItemId: number, categories: string[]) =>
  db
    .insertInto('AgendaItemCategories')
    .values(categories.map((category) => ({ agendaItemId, category })))
    .execute();

const day = 24 * 60 * 60 * 1000;
// Midnight in Toronto on 2026-01-15.
const jan15 = Date.UTC(2026, 0, 15, 5);

// resetDatabase leaves TagCategories alone, and other tests need its seeded rows.
let seeded: ReturnType<typeof tagCategory>[];
beforeAll(async () => {
  seeded = await db.selectFrom('TagCategories').selectAll().execute();
});
afterAll(async () => {
  await db.deleteFrom('TagCategories').execute();
  await db.insertInto('TagCategories').values(seeded).execute();
});

beforeEach(async () => {
  await db.deleteFrom('TagCategories').execute();
  await db
    .insertInto('TagCategories')
    .values([
      tagCategory('subways', 'Public Transit'),
      tagCategory('road-closures', 'Traffic'),
      tagCategory('tenders_100%', 'Public Transit'),
      tagCategory('reports', 'Uncategorized'),
      tagCategory('ferries', 'Water'),
    ])
    .execute();
  await insertAgendaItemRows(db, [
    agendaItem({
      reference: '2026.CC1.1',
      agendaItemId: 1,
      agendaItemTitle: 'Transit plan',
      meetingDate: jan15,
    }),
    agendaItem({
      reference: '2026.CC1.2',
      agendaItemId: 2,
      agendaItemTitle: 'Transit detour with noise',
      meetingDate: jan15 + day,
    }),
    agendaItem({
      reference: '2026.HL1.3',
      agendaItemId: 3,
      agendaItemTitle: 'Annual transit report',
      decisionBodyName: 'Board of Health',
      meetingDate: jan15 + 2 * day,
    }),
    // Considered twice. Only the first meeting's text mentions a tag.
    agendaItem({
      reference: '2026.EX1.4',
      agendaItemId: 4,
      meetingId: 1,
      agendaItemTitle: 'Transit bylaw',
      decisionBodyName: 'Executive Committee',
      meetingDate: jan15 - 30 * day,
    }),
    agendaItem({
      reference: '2026.EX1.4',
      agendaItemId: 4,
      meetingId: 2,
      agendaItemTitle: 'Bylaw',
      meetingDate: jan15 - day,
    }),
  ]);
  await insertTerms(1, ['subways', 'reports']);
  await insertTerms(2, ['road-closures', 'subways', 'tenders_100%']);
  await insertTerms(3, ['reports', 'new-term']);
  await insertTerms(4, ['road-closures']);
  await insertCategories(1, ['Public Transit']);
  await insertCategories(2, ['Public Transit', 'Traffic']);
  await insertCategories(4, ['Traffic']);
});

const list = async (
  filters: Partial<CategoryLabFilters> = {},
  pagination = { page: 1, pageSize: 50 },
) => {
  const { items, totalCount } = await getLabItems(
    db,
    { ...emptyFilters, ...filters },
    pagination,
  );
  return { totalCount, ids: items.map((item) => item.reference.slice(-1)) };
};

describe('getLabItems', () => {
  it('returns one row per item, newest first, from its latest meeting', async () => {
    const { items, totalCount } = await getLabItems(db, emptyFilters, {
      page: 1,
      pageSize: 50,
    });

    expect(totalCount).toBe(4);
    expect(items.map(({ reference }) => reference)).toEqual([
      '2026.HL1.3',
      '2026.CC1.2',
      '2026.CC1.1',
      '2026.EX1.4',
    ]);
    expect(items[3]).toMatchObject({
      title: 'Bylaw',
      decisionBodyName: 'City Council',
      tags: [],
    });
  });

  it('shows tags, categories and the category of each subject term', async () => {
    const { items } = await getLabItems(db, emptyFilters, {
      page: 1,
      pageSize: 50,
    });

    expect(items[0]).toMatchObject({
      tags: ['transit'],
      categories: [],
      subjectTerms: [
        { slug: 'new-term', name: 'new term', categories: [] },
        { slug: 'reports', name: 'reports', categories: ['Uncategorized'] },
      ],
    });
    expect(items[1]).toMatchObject({
      tags: ['transit', 'noise'],
      categories: ['Public Transit', 'Traffic'],
    });
  });

  it('pages through items and still counts them past the last page', async () => {
    expect(await list({}, { page: 2, pageSize: 3 })).toEqual({
      totalCount: 4,
      ids: ['4'],
    });
    expect(await list({}, { page: 9, pageSize: 3 })).toEqual({
      totalCount: 4,
      ids: [],
    });
  });

  it.each<[string, Partial<CategoryLabFilters>, string[]]>([
    ['item text', { text: 'detour' }, ['2']],
    ['part of a reference', { text: 'HL1' }, ['3']],
    ['part of a subject term', { termSearch: 'road clo' }, ['2', '4']],
    ['a subject term with a literal %', { termSearch: '100%' }, ['2']],
    ['a subject term with a literal _', { termSearch: 's_1' }, ['2']],
    ['an exact subject term', { term: 'subways' }, ['2', '1']],
    ['a tag', { tags: ['transit'] }, ['3', '2', '1']],
    ['any of several tags', { tags: ['noise', 'dogs'] }, ['2']],
    ['an excluded tag', { excludedTags: ['transit'] }, ['4']],
    [
      'several excluded tags',
      { excludedTags: ['noise', 'dogs'] },
      ['3', '1', '4'],
    ],
    ['a category', { categories: ['Traffic'] }, ['2', '4']],
    ['no category', { categories: [NO_CATEGORY] }, ['3']],
    [
      'a category or no category',
      { categories: ['Public Transit', NO_CATEGORY] },
      ['3', '2', '1'],
    ],
    ['an excluded category', { excludedCategories: ['Traffic'] }, ['3', '1']],
    [
      'an excluded category and no category',
      { excludedCategories: ['Traffic', NO_CATEGORY] },
      ['1'],
    ],
    ['a category that does not exist', { categories: ['Gone'] }, []],
    [
      'a tag without a category',
      { tags: ['transit'], excludedCategories: ['Public Transit'] },
      ['3'],
    ],
    ['a decision body', { decisionBodies: ['Board of Health'] }, ['3']],
    [
      'only the latest decision body',
      { decisionBodies: ['Executive Committee'] },
      [],
    ],
    [
      'inclusive Toronto dates',
      { from: '2026-01-15', to: '2026-01-16' },
      ['2', '1'],
    ],
  ])('filters by %s', async (_, filters, expected) => {
    expect(await list(filters)).toEqual({
      totalCount: expected.length,
      ids: expected,
    });
  });

  it.each<TagEnum>(['transit', 'noise', 'dogs'])(
    'lists the same items as the search filter for %s',
    async (tag) => {
      const search = await searchAgendaItems(db, {
        options: {
          textQuery: '',
          tags: [tag],
          decisionBodyIds: [],
          sortBy: 'date',
          sortDirection: 'descending',
        },
        pagination: { page: 0, pageSize: 50 },
      });

      expect((await list({ tags: [tag] })).ids).toEqual(
        search.results.map(({ reference }) => reference.slice(-1)),
      );
    },
  );
});

it('getLabFilterOptions lists categories without Uncategorized, and decision bodies', async () => {
  expect(await getLabFilterOptions(db)).toEqual({
    categories: ['Public Transit', 'Traffic', 'Water'],
    decisionBodies: ['Board of Health', 'City Council', 'Executive Committee'],
  });
});

describe('getLabCounts', () => {
  it('counts items per category and tag, including those without items', async () => {
    const counts = await getLabCounts(db);

    expect(counts.itemCount).toBe(4);
    expect(counts.byCategory).toEqual({
      'Public Transit': 2,
      Traffic: 2,
      Water: 0,
      [NO_CATEGORY]: 1,
    });
    expect(counts.byTag).toMatchObject({ transit: 3, noise: 1, dogs: 0 });
  });

  it('matches the number of items each matrix cell links to', async () => {
    const { byTagAndCategory } = await getLabCounts(db);

    expect(byTagAndCategory).toEqual({
      transit: { 'Public Transit': 2, Traffic: 1, [NO_CATEGORY]: 1 },
      noise: { 'Public Transit': 1, Traffic: 1 },
    });
    for (const [tag, cells] of Object.entries(byTagAndCategory)) {
      for (const [category, count] of Object.entries(cells)) {
        const { totalCount } = await list({
          tags: [tag as TagEnum],
          categories: [category],
        });
        expect(totalCount).toBe(count);
      }
    }
  });
});

describe('getLabCategoryTerms', () => {
  it('lists the terms given a category, most items first', async () => {
    expect(await getLabCategoryTerms(db, 'Public Transit')).toEqual([
      { slug: 'subways', name: 'subways', itemCount: 2 },
      { slug: 'tenders_100%', name: 'tenders_100%', itemCount: 1 },
    ]);
  });

  it('for no category, counts only items without one', async () => {
    expect(await getLabCategoryTerms(db, NO_CATEGORY)).toEqual([
      { slug: 'new-term', name: 'new term', itemCount: 1 },
      { slug: 'reports', name: 'reports', itemCount: 1 },
    ]);
  });
});
