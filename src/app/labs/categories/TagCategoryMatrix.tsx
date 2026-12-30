import { getCachedLabCounts } from '@/app/labs/categories/data';
import {
  categoryLabel,
  formatShare,
  itemsHref,
  matrixHref,
  Share,
  sortCategories,
} from '@/app/labs/categories/filters';
import { LabLink } from '@/app/labs/categories/LabLink';
import { cn } from '@/components/ui/utils';
import { allTags, TagEnum } from '@/constants/tags';

const shareOptions: { share: Share; label: string }[] = [
  { share: 'tag', label: 'Share of the tag’s items' },
  { share: 'category', label: 'Share of the category’s items' },
];

export const TagCategoryMatrix = async ({ share }: { share: Share }) => {
  const { byCategory, byTag, byTagAndCategory } = await getCachedLabCounts();
  const categories = sortCategories(Object.keys(byCategory));
  const tags = Object.keys(allTags) as TagEnum[];

  return (
    <>
      <p className="max-w-3xl">
        Each cell shows how many items have both the tag and the category. An
        item with several categories is counted under each one, so a row can add
        up to more than its total. Counts are updated hourly.
      </p>
      <nav aria-label="Shading" className="flex flex-wrap gap-4">
        <span>Shade by:</span>
        {shareOptions.map((option) => (
          <LabLink
            key={option.share}
            href={matrixHref(option.share)}
            scroll={false}
            aria-current={option.share === share ? 'true' : undefined}
            className="classic-link aria-[current=true]:font-bold aria-[current=true]:no-underline"
          >
            {option.label}
          </LabLink>
        ))}
      </nav>
      <div className="overflow-x-auto bg-white dark:bg-neutral-900 dark:text-neutral-50 rounded-md">
        <table className="text-sm">
          <thead>
            <tr className="align-bottom">
              <th
                scope="col"
                className="sticky left-0 bg-white dark:bg-neutral-900 p-2 text-left"
              >
                Tag
              </th>
              {categories.map((category) => (
                <th key={category} scope="col" className="p-1 font-normal">
                  <div className="[writing-mode:vertical-rl] rotate-180 mx-auto">
                    {categoryLabel(category)} (
                    {byCategory[category].toLocaleString('en-CA')})
                  </div>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {tags.map((tag) => {
              const { displayName } = allTags[tag];
              // A tag added since the counts were cached isn't in them yet.
              const tagCount = byTag[tag] ?? 0;
              return (
                <tr key={tag}>
                  <th
                    scope="row"
                    className="sticky left-0 bg-white dark:bg-neutral-900 p-2 text-left font-normal whitespace-nowrap"
                  >
                    {displayName} ({tagCount.toLocaleString('en-CA')})
                  </th>
                  {categories.map((category) => {
                    const count = byTagAndCategory[tag]?.[category] ?? 0;
                    const total =
                      share === 'tag' ? tagCount : byCategory[category];
                    const portion = total > 0 ? count / total : 0;
                    const of =
                      share === 'tag'
                        ? `items tagged ${displayName}`
                        : categoryLabel(category);
                    return (
                      <td
                        key={category}
                        className={cn(
                          'text-center border',
                          portion > 0.8 && 'text-white',
                        )}
                        style={{
                          backgroundColor: `rgb(var(--primary) / ${portion.toFixed(3)})`,
                        }}
                        title={`${displayName} and ${categoryLabel(category)}: ${formatShare(count, total)} of ${of}`}
                      >
                        {count > 0 ? (
                          <LabLink
                            href={itemsHref({
                              tags: [tag],
                              categories: [category],
                            })}
                            className="block p-2 hover:underline"
                          >
                            {count}
                          </LabLink>
                        ) : (
                          <span className="text-neutral-500 dark:text-neutral-400">
                            0
                          </span>
                        )}
                      </td>
                    );
                  })}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </>
  );
};
