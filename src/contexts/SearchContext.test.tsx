import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it, vi } from 'vitest';
import { SEARCH_DEBOUNCE_DELAY_MS } from '@/constants/search';
import { SearchProvider, useSearch } from '@/contexts/SearchContext';

it('retries a failed page before advancing without skipping or duplicating items', async () => {
  // Vitest runs in Node. The reader renders no elements, so React only needs a container.
  const document = { addEventListener() {}, defaultView: null };
  vi.stubGlobal('window', { document, HTMLIFrameElement: class {} });
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  const root = createRoot({
    nodeType: 1,
    tagName: 'DIV',
    ownerDocument: document,
    addEventListener() {},
  } as unknown as HTMLElement);
  let search: ReturnType<typeof useSearch>;
  function Reader() {
    search = useSearch();
    return null;
  }

  const pages: number[] = [];
  const items = Array.from({ length: 30 }, (_, i) => i + 1);
  vi.stubGlobal('fetch', async (url: string) => {
    const params = new URL(url, 'http://localhost').searchParams;
    const page = Number(params.get('page'));
    const pageSize = Number(params.get('pageSize'));
    pages.push(page);
    if (page === 1 && pages.length === 2) {
      return Response.json({}, { status: 503 });
    }
    return Response.json({
      page,
      pageSize,
      totalCount: items.length,
      results: items.slice(page * pageSize, (page + 1) * pageSize),
    });
  });
  vi.spyOn(console, 'error').mockImplementationOnce(() => {});
  vi.useFakeTimers();
  try {
    await act(() =>
      root.render(
        <SearchProvider>
          <Reader />
        </SearchProvider>,
      ),
    );
    await act(() => vi.advanceTimersByTimeAsync(SEARCH_DEBOUNCE_DELAY_MS));
    for (let i = 0; i < 3; i++) {
      await act(() => search.getNextPage());
    }
    expect(pages).toEqual([0, 1, 1, 2]);
    expect(search!.searchResults?.results).toEqual(items);
    expect(search!.hasMoreSearchResults).toBe(false);
  } finally {
    await act(() => root.unmount());
    vi.useRealTimers();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  }
});
