import { categories } from '@/constants/categories';
import definitions from '@ml/prod/inputs/categories.json';
import rules from '@ml/prod/inputs/post-processing-rules.json';
import { describe, expect, it } from 'vitest';

const slugs = categories.map(({ slug }) => slug);

describe('categories', () => {
  it('has unique slugs', () => {
    expect(new Set(slugs).size).toBe(slugs.length);
  });

  it.each(slugs)('has a URL-safe slug: %s', (slug) => {
    expect(slug).toMatch(/^[a-z0-9]+(-[a-z0-9]+)*$/);
  });

  it.each(definitions)('has a name and description: $slug', (definition) => {
    expect(definition.name.trim()).not.toBe('');
    expect(definition.description.trim()).not.toBe('');
  });

  it('defines every category used by the post-processing rules', () => {
    const unknown = rules.filter(({ category }) => !slugs.includes(category));
    expect(unknown).toEqual([]);
  });
});
