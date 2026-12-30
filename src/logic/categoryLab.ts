import type { TagEnum } from '@/constants/tags';

// Shared by the queries and the UI of /labs/categories.

/** Stands for "no category" wherever a category name is expected. */
export const NO_CATEGORY = 'none';

/**
 * Values within one list are alternatives. Different filters must all match.
 * Dates are YYYY-MM-DD, inclusive, in Toronto time.
 */
export type CategoryLabFilters = {
  text: string;
  /** Part of a subject term. */
  termSearch: string;
  /** Slug of one exact subject term. */
  term?: string;
  tags: TagEnum[];
  excludedTags: TagEnum[];
  /** Category names or NO_CATEGORY. */
  categories: string[];
  /** Category names or NO_CATEGORY. */
  excludedCategories: string[];
  decisionBodies: string[];
  from?: string;
  to?: string;
};
