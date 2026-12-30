import definitions from '@ml/prod/inputs/categories.json';

export type Category = {
  /** Stored in the database and used in URLs, so it must never change. */
  slug: string;
  displayName: string;
};

export const categories: Category[] = definitions.map(({ slug, name }) => ({
  slug,
  displayName: name,
}));
