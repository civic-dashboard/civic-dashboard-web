import { unstable_cache } from 'next/cache';
import { createDB } from '@/database/kyselyDb';
import {
  getLabCategoryTerms,
  getLabCounts,
  getLabFilterOptions,
} from '@/database/queries/categoryLab';

const options = { revalidate: 3600 };

export const getCachedLabFilterOptions = unstable_cache(
  () => getLabFilterOptions(createDB()),
  ['category-lab-filter-options'],
  options,
);

export const getCachedLabCounts = unstable_cache(
  () => getLabCounts(createDB()),
  ['category-lab-counts'],
  options,
);

/** Only pass categories that exist, because each argument gets its own cache entry. */
export const getCachedLabCategoryTerms = unstable_cache(
  (category: string) => getLabCategoryTerms(createDB(), category),
  ['category-lab-category-terms'],
  options,
);
