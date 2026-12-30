import { itemsHref } from '@/app/labs/categories/filters';
import { LabLink } from '@/app/labs/categories/LabLink';
import { allTags } from '@/constants/tags';
import { createDB } from '@/database/kyselyDb';
import { getLabItems, LabItem } from '@/database/queries/categoryLab';
import type { CategoryLabFilters } from '@/logic/categoryLab';

const PAGE_SIZE = 50;

const dateFormatter = new Intl.DateTimeFormat('en-CA', {
  dateStyle: 'medium',
  timeZone: 'America/Toronto',
});

const ItemRow = ({ item }: { item: LabItem }) => (
  <tr className="border-t align-top *:p-2">
    <td className="whitespace-nowrap">
      {dateFormatter.format(item.meetingDate)}
    </td>
    <td className="min-w-60">
      <LabLink href={`/actions/item/${item.reference}`} target="_blank">
        {item.title}
      </LabLink>
      <div className="text-neutral-500 dark:text-neutral-400">
        {item.reference}
      </div>
    </td>
    <td>{item.decisionBodyName}</td>
    <td>{item.tags.map((tag) => allTags[tag].displayName).join(', ')}</td>
    <td>
      {item.categories.length > 0 ? (
        item.categories.map((category) => <div key={category}>{category}</div>)
      ) : (
        <em>No category</em>
      )}
    </td>
    <td className="min-w-72">
      <ul>
        {item.subjectTerms.map(({ slug, name, categories }) => (
          <li key={slug}>
            <LabLink href={itemsHref({ term: slug })}>{name}</LabLink>
            <span className="text-neutral-600 dark:text-neutral-300">
              {' → '}
              {categories.join(', ') || 'not classified yet'}
            </span>
          </li>
        ))}
      </ul>
    </td>
  </tr>
);

export const ItemsTable = async ({
  filters,
  page,
}: {
  filters: CategoryLabFilters;
  page: number;
}) => {
  const { totalCount, items } = await getLabItems(createDB(), filters, {
    page,
    pageSize: PAGE_SIZE,
  });
  const pageCount = Math.max(1, Math.ceil(totalCount / PAGE_SIZE));

  const pagination = (
    <nav aria-label="Pages" className="flex flex-wrap gap-4">
      <span>
        {totalCount.toLocaleString('en-CA')}{' '}
        {totalCount === 1 ? 'item' : 'items'}
      </span>
      {page > 1 && (
        <LabLink href={itemsHref(filters, Math.min(page - 1, pageCount))}>
          Previous
        </LabLink>
      )}
      <span>
        Page {page} of {pageCount}
      </span>
      {page < pageCount && (
        <LabLink href={itemsHref(filters, page + 1)}>Next</LabLink>
      )}
    </nav>
  );

  return (
    <>
      {pagination}
      <div className="overflow-x-auto bg-white dark:bg-neutral-900 dark:text-neutral-50 rounded-md">
        <table className="w-full text-sm text-left">
          <thead>
            <tr className="*:p-2">
              <th scope="col">Date</th>
              <th scope="col">Title</th>
              <th scope="col">Decision body</th>
              <th scope="col">Tags</th>
              <th scope="col">Categories</th>
              <th scope="col">Subject terms → category</th>
            </tr>
          </thead>
          <tbody>
            {items.map((item) => (
              <ItemRow key={item.reference} item={item} />
            ))}
          </tbody>
        </table>
        {items.length === 0 && <p className="p-4">No items match.</p>}
      </div>
      {items.length > 0 && pagination}
    </>
  );
};
