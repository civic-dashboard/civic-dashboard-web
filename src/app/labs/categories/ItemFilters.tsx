'use client';

import { X } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { ReactNode, useOptimistic, useRef, useTransition } from 'react';
import {
  emptyFilters,
  itemsHref,
  NO_CATEGORY_LABEL,
} from '@/app/labs/categories/filters';
import { Button } from '@/components/ui/button';
import { ChipButton } from '@/components/ui/chip';
import { Combobox } from '@/components/ui/combobox';
import { Input } from '@/components/ui/input';
import { allTags } from '@/constants/tags';
import { type CategoryLabFilters, NO_CATEGORY } from '@/logic/categoryLab';

type ListFilter =
  | 'tags'
  | 'excludedTags'
  | 'categories'
  | 'excludedCategories'
  | 'decisionBodies';

const Field = ({ label, children }: { label: string; children: ReactNode }) => (
  <label className="flex flex-col gap-1 text-sm font-semibold">
    {label}
    {children}
  </label>
);

const tagOptions = Object.entries(allTags).map(([id, { displayName }]) => ({
  id,
  label: displayName,
}));

export const ItemFilters = ({
  filters: appliedFilters,
  options,
}: {
  filters: CategoryLabFilters;
  options: { categories: string[]; decisionBodies: string[] };
}) => {
  const router = useRouter();
  const formRef = useRef<HTMLFormElement>(null);
  const [, startTransition] = useTransition();
  // Shows a selection at once, and lets a second one build on it, while the
  // page for the first is still loading.
  const [filters, setFilters] = useOptimistic(appliedFilters);

  const apply = (next: CategoryLabFilters) =>
    startTransition(() => {
      setFilters(next);
      router.push(itemsHref(next), { scroll: false });
    });

  const update = (changes: Partial<CategoryLabFilters> = {}) => {
    const form = new FormData(formRef.current!);
    const field = (name: string) => String(form.get(name) ?? '').trim();
    apply({
      ...filters,
      text: field('q'),
      termSearch: field('termSearch'),
      from: field('from') || undefined,
      to: field('to') || undefined,
      ...changes,
    });
  };

  const select = (
    name: ListFilter,
    label: string,
    placeholder: string,
    choices: { id: string; label: string }[],
  ) => {
    const selected: string[] = filters[name];
    // Combobox needs an option for every selected value, and an old link can
    // name a category that no longer exists.
    const missing = selected.filter(
      (id) => !choices.some((choice) => choice.id === id),
    );
    return (
      <div
        role="group"
        aria-label={label}
        className="flex flex-col gap-1 text-sm font-semibold"
      >
        {label}
        <Combobox
          multiple
          options={[...choices, ...missing.map((id) => ({ id, label: id }))]}
          value={selected}
          placeholder={placeholder}
          noResults="No matches"
          onSelect={(id) =>
            update({
              [name]: selected.includes(id)
                ? selected.filter((value) => value !== id)
                : [...selected, id],
            })
          }
        />
      </div>
    );
  };

  const categoryOptions = [
    { id: NO_CATEGORY, label: NO_CATEGORY_LABEL },
    ...options.categories.map((name) => ({ id: name, label: name })),
  ];

  return (
    <form
      ref={formRef}
      className="flex flex-wrap items-end gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        update();
      }}
    >
      <Field label="Search items">
        <Input
          key={appliedFilters.text}
          name="q"
          type="search"
          defaultValue={appliedFilters.text}
        />
      </Field>
      <Field label="Search subject terms">
        <Input
          key={appliedFilters.termSearch}
          name="termSearch"
          type="search"
          defaultValue={appliedFilters.termSearch}
        />
      </Field>
      <Field label="From">
        <Input
          key={appliedFilters.from}
          name="from"
          type="date"
          defaultValue={appliedFilters.from}
        />
      </Field>
      <Field label="To">
        <Input
          key={appliedFilters.to}
          name="to"
          type="date"
          defaultValue={appliedFilters.to}
        />
      </Field>
      <Button size="sm" type="submit">
        Search
      </Button>
      <div className="basis-full" />
      {select('tags', 'Has any of these tags', 'Any tag', tagOptions)}
      {select('excludedTags', 'Has none of these tags', 'None', tagOptions)}
      {select(
        'categories',
        'In any of these categories',
        'Any category',
        categoryOptions,
      )}
      {select(
        'excludedCategories',
        'In none of these categories',
        'None',
        categoryOptions,
      )}
      {select(
        'decisionBodies',
        'Decision body',
        'Any decision body',
        options.decisionBodies.map((name) => ({ id: name, label: name })),
      )}
      {filters.term && (
        <ChipButton
          type="button"
          variant="sky"
          onClick={() => update({ term: undefined })}
          aria-label={`Remove subject term filter ${filters.term}`}
        >
          Subject term: {filters.term} <X size={16} />
        </ChipButton>
      )}
      <Button
        size="sm"
        variant="outline"
        type="button"
        onClick={() => {
          formRef.current?.reset();
          apply(emptyFilters);
        }}
      >
        Clear filters
      </Button>
    </form>
  );
};
