import { describe, expect, it } from 'vitest';
import {
  emptyFilters,
  itemsHref,
  PageSearchParams,
  parseFilters,
  parsePage,
  sortCategories,
} from '@/app/labs/categories/filters';
import { CategoryLabFilters, NO_CATEGORY } from '@/logic/categoryLab';

const paramsFromHref = (href: string): PageSearchParams => {
  const params = new URL(href, 'http://localhost').searchParams;
  return Object.fromEntries(
    [...params.keys()].map((key) => [key, params.getAll(key)]),
  );
};

describe('itemsHref and parseFilters', () => {
  it('keeps every filter through the URL', () => {
    const filters: CategoryLabFilters = {
      text: 'bike & "bus lanes"',
      termSearch: '50% off',
      term: 'public-transit',
      tags: ['transit', 'childCare'],
      excludedTags: ['bikes'],
      categories: ['Arts, Culture & Heritage', NO_CATEGORY],
      excludedCategories: ['Seniors & Aging'],
      decisionBodies: ['City Council', 'Board of Health'],
      from: '2026-01-01',
      to: '2026-01-31',
    };

    const params = paramsFromHref(itemsHref(filters, 3));

    expect(parseFilters(params)).toEqual(filters);
    expect(parsePage(params)).toBe(3);
  });

  it('leaves empty filters and page 1 out of the URL', () => {
    expect(itemsHref(emptyFilters)).toBe('/labs/categories');
  });
});

describe('parseFilters', () => {
  it('drops unknown tags but keeps unknown categories', () => {
    expect(
      parseFilters({ tag: ['transit', 'nope'], category: 'Old category' }),
    ).toMatchObject({ tags: ['transit'], categories: ['Old category'] });
  });

  it.each(['2026-02-30', '2026-13-01', '01/02/2026', 'today'])(
    'ignores the invalid date %s',
    (from) => {
      expect(parseFilters({ from }).from).toBeUndefined();
    },
  );

  it('removes null characters, which Postgres rejects', () => {
    expect(parseFilters({ q: 'bike\0s' }).text).toBe('bikes');
  });
});

it.each([undefined, '0', '-1', '1.5', 'x', '99999999'])(
  'reads page %s as page 1',
  (page) => {
    expect(parsePage({ page })).toBe(1);
  },
);

it('sorts categories by name with "no category" last', () => {
  expect(sortCategories(['Water', NO_CATEGORY, 'arts', 'Housing'])).toEqual([
    'arts',
    'Housing',
    'Water',
    NO_CATEGORY,
  ]);
});
