import { buildCategoryMapping } from '@/scripts/generateCategoryMapping';
import { describe, expect, it } from 'vitest';

const categories = new Set(['biking', 'traffic']);
const row = (subject_term: string, max_cat: string) => ({
  subject_term,
  max_cat,
});

describe('buildCategoryMapping', () => {
  it('gives each term its category and the forms stored in the database', () => {
    const { entries } = buildCategoryMapping(
      [row('Bike Lanes', 'biking')],
      categories,
    );

    expect(entries).toEqual([
      {
        tagRaw: 'Bike Lanes',
        category: 'biking',
        tagNormalized: 'Bike Lanes',
        tagSlug: 'bike-lanes',
      },
    ]);
  });

  it('marks terms with an unknown category as Uncategorized', () => {
    const { entries, skippedInvalid } = buildCategoryMapping(
      [row('zoos', 'Uncategorized'), row('parking', 'Not a category')],
      categories,
    );

    expect(entries.map(({ tagRaw, category }) => [tagRaw, category])).toEqual([
      ['parking', 'Uncategorized'],
      ['zoos', 'Uncategorized'],
    ]);
    expect(skippedInvalid).toHaveLength(2);
  });

  it('keeps one entry when terms share a category and a slug', () => {
    const { entries, duplicates } = buildCategoryMapping(
      [row('metis', 'traffic'), row('métis', 'traffic')],
      categories,
    );

    expect(entries).toHaveLength(1);
    expect(duplicates).toHaveLength(1);
  });

  it('ignores rows with no subject term', () => {
    const { entries } = buildCategoryMapping([row('', 'biking')], categories);

    expect(entries).toEqual([]);
  });
});
