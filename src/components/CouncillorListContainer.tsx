'use client';

import { useState, useMemo } from 'react';
import { PostalCodeSearch } from '@/components/PostalCodeSearch';
import { CouncillorsList } from '@/components/CouncillorsList';
import { SearchInput } from '@/components/SearchInput';
import { Role } from '@/app/councillors/page';

export function CouncillorListContainer({
  councillors,
}: {
  councillors: Array<{
    contactSlug: string;
    photoUrl: string | null;
    contactName: string;
    wardName: string | null;
    wardId: string | null;
    role: Role;
    searchTarget: string;
  }>;
}) {
  const [wardIds, setWardIds] = useState<string[]>([]);
  const [query, setQuery] = useState('');

  const filteredCouncillors = useMemo(() => {
    const cleanedQuery = query.trim().toLocaleLowerCase();

    let filtered = councillors;

    if (wardIds.length > 0) {
      filtered = filtered.filter(
        (c) => c.role !== 'Mayor' && c.wardId && wardIds.includes(c.wardId),
      );
    }

    if (!cleanedQuery) return filtered;

    return filtered.filter((councillor) =>
      councillor.searchTarget.includes(cleanedQuery),
    );
  }, [councillors, query, wardIds]);

  return (
    <>
      <section className="mb-6">
        <h1 className="text-3xl font-bold mb-2">Current Toronto Councillors</h1>
        <p className="text-muted-foreground mb-6">
          Each councillor serves one ward, and all Toronto wards are listed
          below.
        </p>
        <div className="bg-muted/50 p-4 rounded-lg border border-border space-y-4">
          <h2 className="text-lg font-semibold">Find Your Councillor</h2>
          <p className="text-sm text-muted-foreground">
            Search by councillor name, or enter your postal code to find the
            councillor for your ward.
          </p>

          <div className="flex flex-col gap-3 sm:flex-row">
            {wardIds.length === 0 && (
              <>
                <div className="w-full sm:w-[250px] flex flex-col">
                  <span>Councillor name</span>
                  <SearchInput
                    value={query}
                    onChange={setQuery}
                    placeholder="Search councillor's name"
                    aria-label="Filter the list of councillors by name and ward"
                    searchDelay={400}
                  />
                </div>

                <div className="self-center sm:mt-4">or</div>
              </>
            )}

            <div className="flex flex-col">
              <label htmlFor="postal-code">Postal Code</label>
              <PostalCodeSearch
                onWardsFound={setWardIds}
                onInputChange={(value) => {
                  if (value.trim().length > 0) {
                    setQuery('');
                  }
                }}
              />
            </div>
          </div>
        </div>
      </section>
      <section>
        <CouncillorsList councillors={filteredCouncillors} query={query} />
      </section>
    </>
  );
}
