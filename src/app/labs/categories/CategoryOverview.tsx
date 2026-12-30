import {
  getCachedLabCategoryTerms,
  getCachedLabCounts,
} from '@/app/labs/categories/data';
import {
  categoryLabel,
  formatShare,
  itemsHref,
  overviewHref,
  sortCategories,
} from '@/app/labs/categories/filters';
import { LabLink } from '@/app/labs/categories/LabLink';
import { NO_CATEGORY } from '@/logic/categoryLab';

const CategoryTerms = async ({ category }: { category: string }) => {
  const terms = await getCachedLabCategoryTerms(category);
  if (terms.length === 0) return <p>No subject terms.</p>;
  return (
    <ul className="columns-2xs text-sm">
      {terms.map(({ slug, name, itemCount }) => (
        <li key={slug}>
          <LabLink
            href={itemsHref({
              term: slug,
              // These terms can also be on items that have a category.
              categories: category === NO_CATEGORY ? [NO_CATEGORY] : [],
            })}
          >
            {name}
          </LabLink>{' '}
          {itemCount.toLocaleString('en-CA')}
        </li>
      ))}
    </ul>
  );
};

export const CategoryOverview = async ({ open }: { open: string[] }) => {
  const { itemCount, byCategory } = await getCachedLabCounts();
  const categories = sortCategories(Object.keys(byCategory));

  return (
    <>
      <p>
        {itemCount.toLocaleString('en-CA')} items. Counts are updated hourly.
        Expand a category to see its subject terms by item count.
      </p>
      <ul className="bg-white dark:bg-neutral-900 dark:text-neutral-50 rounded-md divide-y">
        {categories.map((category) => {
          const isOpen = open.includes(category);
          const label = categoryLabel(category);
          return (
            <li key={category} className="p-2">
              <div className="flex flex-wrap items-center gap-x-4">
                <LabLink
                  href={overviewHref(
                    isOpen
                      ? open.filter((name) => name !== category)
                      : [...open, category],
                  )}
                  scroll={false}
                  aria-label={`${isOpen ? 'Collapse' : 'Expand'} ${label}`}
                  className="w-6 text-center font-bold"
                >
                  {isOpen ? '−' : '+'}
                </LabLink>
                <span className="w-80">
                  <LabLink href={itemsHref({ categories: [category] })}>
                    {label}
                  </LabLink>
                </span>
                <span>
                  {byCategory[category].toLocaleString('en-CA')} items (
                  {formatShare(byCategory[category], itemCount)})
                </span>
              </div>
              {isOpen && (
                <div className="pl-10 pt-2">
                  <CategoryTerms category={category} />
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </>
  );
};
