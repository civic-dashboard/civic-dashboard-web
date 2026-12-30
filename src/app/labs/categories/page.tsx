import { Metadata } from 'next';
import { Suspense } from 'react';
import { PrototypeNotice } from '@/app/labs/PrototypeNotice';
import { CategoryOverview } from '@/app/labs/categories/CategoryOverview';
import { ItemFilters } from '@/app/labs/categories/ItemFilters';
import { ItemsTable } from '@/app/labs/categories/ItemsTable';
import { LabLink } from '@/app/labs/categories/LabLink';
import { TagCategoryMatrix } from '@/app/labs/categories/TagCategoryMatrix';
import { getCachedLabFilterOptions } from '@/app/labs/categories/data';
import {
  getAll,
  LAB_PATH,
  PageSearchParams,
  parseFilters,
  parsePage,
  parseShare,
  parseView,
  View,
} from '@/app/labs/categories/filters';
import { Spinner } from '@/components/ui/spinner';

export const metadata: Metadata = {
  title: 'Agenda Item Categories',
  description: 'Compare categories and tags on live agenda items',
  // Every combination of filters is a separate URL that queries the database.
  robots: { index: false, follow: false },
};

const tabs: { view: View; label: string; href: string }[] = [
  { view: 'items', label: 'Items', href: LAB_PATH },
  {
    view: 'overview',
    label: 'Category overview',
    href: `${LAB_PATH}?view=overview`,
  },
  {
    view: 'matrix',
    label: 'Tag and category matrix',
    href: `${LAB_PATH}?view=matrix`,
  },
];

const ItemsView = async ({ params }: { params: PageSearchParams }) => {
  const filters = parseFilters(params);
  const page = parsePage(params);
  return (
    <>
      <ItemFilters
        filters={filters}
        options={await getCachedLabFilterOptions()}
      />
      <Suspense key={JSON.stringify([filters, page])} fallback={<Spinner />}>
        <ItemsTable filters={filters} page={page} />
      </Suspense>
    </>
  );
};

export default async function CategoriesLab({
  searchParams,
}: {
  searchParams: Promise<PageSearchParams>;
}) {
  const params = await searchParams;
  const view = parseView(params);

  return (
    <main className="min-h-screen w-full">
      <PrototypeNotice>
        This page shows the new agenda item categories on live agenda items,
        next to the tags they will replace in search. It is a tool for
        contributors, and nothing here changes the rest of the site.
      </PrototypeNotice>
      <div className="p-4 sm:p-8 flex flex-col gap-4">
        <h1>Agenda item categories</h1>
        <p className="max-w-3xl">
          Categories come from an item’s subject terms. Tags match words in an
          item’s text, the same way the tag filters in search do. The two can
          differ, and an item can have several of each.
        </p>
        <nav aria-label="Views" className="flex flex-wrap gap-6 border-b">
          {tabs.map((tab) => (
            <LabLink
              key={tab.view}
              href={tab.href}
              aria-current={tab.view === view ? 'page' : undefined}
              className="py-2 font-semibold border-b-2 border-transparent hover:underline aria-[current=page]:border-primary"
            >
              {tab.label}
            </LabLink>
          ))}
        </nav>
        <Suspense key={view} fallback={<Spinner />}>
          {view === 'items' && <ItemsView params={params} />}
          {view === 'overview' && (
            <CategoryOverview open={getAll(params, 'open')} />
          )}
          {view === 'matrix' && (
            <TagCategoryMatrix share={parseShare(params)} />
          )}
        </Suspense>
      </div>
    </main>
  );
}
