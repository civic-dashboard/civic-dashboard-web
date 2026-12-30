import { isTag, TagEnum } from '@/constants/tags';
import { CategoryLabFilters, NO_CATEGORY } from '@/logic/categoryLab';

export const LAB_PATH = '/labs/categories';

export const views = ['items', 'overview', 'matrix'] as const;
export type View = (typeof views)[number];

export type PageSearchParams = Record<string, string | string[] | undefined>;

export const emptyFilters: CategoryLabFilters = {
  text: '',
  termSearch: '',
  tags: [],
  excludedTags: [],
  categories: [],
  excludedCategories: [],
  decisionBodies: [],
};

// Postgres rejects null characters in text parameters.
const clean = (value: string) => value.replaceAll('\0', '').trim();

export const getAll = (params: PageSearchParams, name: string): string[] => {
  const values = [params[name] ?? []].flat().map(clean).filter(Boolean);
  return [...new Set(values)];
};

const getFirst = (params: PageSearchParams, name: string) =>
  getAll(params, name)[0];

const parseDate = (value: string | undefined) => {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return undefined;
  const date = new Date(`${value}T00:00:00Z`);
  // Rejects dates such as 2026-02-30, which JavaScript rolls into March.
  return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(value)
    ? value
    : undefined;
};

export const parseView = (params: PageSearchParams): View =>
  views.find((view) => view === getFirst(params, 'view')) ?? 'items';

/** Page numbers in the URL start at 1. */
export const parsePage = (params: PageSearchParams): number => {
  const page = getFirst(params, 'page') ?? '';
  return /^[1-9]\d{0,5}$/.test(page) ? parseInt(page) : 1;
};

/** Categories that no longer exist are kept, so an old link shows no items instead of all of them. */
export const parseFilters = (params: PageSearchParams): CategoryLabFilters => ({
  text: getFirst(params, 'q') ?? '',
  termSearch: getFirst(params, 'termSearch') ?? '',
  term: getFirst(params, 'term'),
  tags: getAll(params, 'tag').filter(isTag),
  excludedTags: getAll(params, 'notTag').filter(isTag),
  categories: getAll(params, 'category'),
  excludedCategories: getAll(params, 'notCategory'),
  decisionBodies: getAll(params, 'body'),
  from: parseDate(getFirst(params, 'from')),
  to: parseDate(getFirst(params, 'to')),
});

export const itemsHref = (
  filters: Partial<CategoryLabFilters>,
  page = 1,
): string => {
  const params = new URLSearchParams();
  const append = (name: string, values: (string | TagEnum | undefined)[]) =>
    values.forEach((value) => value && params.append(name, value));

  append('q', [filters.text]);
  append('termSearch', [filters.termSearch]);
  append('term', [filters.term]);
  append('tag', filters.tags ?? []);
  append('notTag', filters.excludedTags ?? []);
  append('category', filters.categories ?? []);
  append('notCategory', filters.excludedCategories ?? []);
  append('body', filters.decisionBodies ?? []);
  append('from', [filters.from]);
  append('to', [filters.to]);
  if (page > 1) params.set('page', page.toString());

  return params.size > 0 ? `${LAB_PATH}?${params}` : LAB_PATH;
};

export const overviewHref = (open: string[]): string => {
  const params = new URLSearchParams({ view: 'overview' });
  open.forEach((category) => params.append('open', category));
  return `${LAB_PATH}?${params}`;
};

/** Whether matrix cells are a percentage of their row or of their column. */
export type Share = 'tag' | 'category';

export const parseShare = (params: PageSearchParams): Share =>
  getFirst(params, 'share') === 'category' ? 'category' : 'tag';

export const matrixHref = (share: Share): string =>
  `${LAB_PATH}?view=matrix&share=${share}`;

export const NO_CATEGORY_LABEL = 'No category';

export const categoryLabel = (category: string) =>
  category === NO_CATEGORY ? NO_CATEGORY_LABEL : category;

/** Alphabetical, with "no category" last. */
export const sortCategories = (categories: string[]) =>
  categories.toSorted(
    (a, b) =>
      Number(a === NO_CATEGORY) - Number(b === NO_CATEGORY) ||
      a.localeCompare(b),
  );

export const formatShare = (count: number, total: number) =>
  total > 0 ? `${((100 * count) / total).toFixed(1)}%` : '0%';
