import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, expect, it, vi } from 'vitest';
import { PAGE_LIMIT, SEARCH_DEBOUNCE_DELAY_MS } from '@/constants/search';
import { SearchProvider, useSearch } from '@/contexts/SearchContext';

const items = Array.from({ length: 4 * PAGE_LIMIT }, (_, i) => i + 1);
const filtered = items.slice(-PAGE_LIMIT - 1);
const advance = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));

let search: ReturnType<typeof useSearch>;
let root: ReturnType<typeof createRoot>;

afterEach(async () => {
  await act(() => root.unmount());
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

async function renderSearch(
  shouldFail: (page: number, tag: string | null) => boolean | Promise<boolean>,
) {
  // Vitest runs in Node. The reader renders no elements, so React only needs a container.
  const document = { addEventListener() {}, defaultView: null };
  vi.stubGlobal('window', { document, HTMLIFrameElement: class {} });
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  root = createRoot({
    nodeType: 1,
    tagName: 'DIV',
    ownerDocument: document,
    addEventListener() {},
  } as unknown as HTMLElement);
  function Reader() {
    search = useSearch();
    return null;
  }

  const requests: [string | null, number][] = [];
  vi.stubGlobal('fetch', async (url: string) => {
    const params = new URL(url, 'http://localhost').searchParams;
    const page = Number(params.get('page'));
    const pageSize = Number(params.get('pageSize'));
    const tag = params.get('tags');
    requests.push([tag, page]);
    if (await shouldFail(page, tag)) return Response.json({}, { status: 500 });
    const results = tag ? filtered : items;
    return Response.json({
      page,
      pageSize,
      totalCount: results.length,
      results: results.slice(page * pageSize, (page + 1) * pageSize),
    });
  });
  vi.useFakeTimers();
  await act(() =>
    root.render(
      <SearchProvider>
        <Reader />
      </SearchProvider>,
    ),
  );
  await advance(SEARCH_DEBOUNCE_DELAY_MS);
  return requests;
}

const scroll = () => act(() => search.getNextPage());
const filter = () =>
  act(() =>
    search.setSearchOptions((opts) => ({ ...opts, tags: ['housing'] })),
  );

it('retries a failed page before advancing without skipping or duplicating items', async () => {
  let failed = false;
  const requests = await renderSearch((page) => {
    if (page !== 1 || failed) return false;
    failed = true;
    return true;
  });
  await scroll();
  await advance(500);
  await scroll();
  await scroll();
  expect(requests.map(([, page]) => page)).toEqual([0, 1, 1, 2, 3]);
  expect(search.searchResults?.results).toEqual(items);
  expect(search.hasMoreSearchResults).toBe(false);
});

it('retries filtered page zero after three unfiltered pages and replaces the old results', async () => {
  let offline = true;
  const requests = await renderSearch((_, tag) => !!tag && offline);
  await scroll();
  await scroll();
  await filter();
  await advance(SEARCH_DEBOUNCE_DELAY_MS);
  await scroll();
  expect(search.searchResults).toBeNull();
  offline = false;
  await advance(500);
  await scroll();
  expect(requests).toEqual([
    [null, 0],
    [null, 1],
    [null, 2],
    ['housing', 0],
    ['housing', 0],
    ['housing', 1],
  ]);
  expect(search.searchResults?.results).toEqual(filtered);
});

it('limits retries despite repeated scroll events and allows manual recovery', async () => {
  vi.spyOn(console, 'error').mockImplementationOnce(() => {});
  let offline = true;
  const requests = await renderSearch((page) => page === 1 && offline);
  await scroll();
  await advance(499);
  await scroll();
  expect(requests).toHaveLength(2);
  await advance(1000);
  expect(requests).toHaveLength(3);
  await advance(1);
  for (let i = 0; i < 10; i++) await scroll();
  await advance(60000);
  expect(requests.map(([, page]) => page)).toEqual([0, 1, 1, 1]);
  expect(search.searchResults?.results).toEqual(items.slice(0, PAGE_LIMIT));
  expect(search.searchFailed).toBe(true);
  offline = false;
  await act(() => search.retrySearch());
  expect(search.searchFailed).toBe(false);
  expect(search.searchResults?.results).toEqual(items.slice(0, 2 * PAGE_LIMIT));
});

it('cancels pending retries when filters change', async () => {
  const requests = await renderSearch((page) => page === 1);
  await scroll();
  await filter();
  await advance(60000);
  expect(requests).toEqual([
    [null, 0],
    [null, 1],
    ['housing', 0],
  ]);
  expect(search.searchResults?.results).toEqual(filtered.slice(0, PAGE_LIMIT));
});

it('can recover from a failed initial load without a scroll sentinel', async () => {
  vi.spyOn(console, 'error').mockImplementationOnce(() => {});
  let offline = true;
  const requests = await renderSearch(() => offline);
  await advance(60000);
  expect(requests.map(([, page]) => page)).toEqual([0, 0, 0]);
  expect(search.searchFailed).toBe(true);
  expect(search.searchResults).toBeNull();
  offline = false;
  await act(() => search.retrySearch());
  await advance(SEARCH_DEBOUNCE_DELAY_MS);
  expect(search.searchFailed).toBe(false);
  expect(search.searchResults?.results).toEqual(items.slice(0, PAGE_LIMIT));
});

it('ignores a late response from an unfiltered page after switching tags', async () => {
  const pending = Promise.withResolvers<boolean>();
  await renderSearch((page) => (page === 1 ? pending.promise : false));
  await scroll();
  expect(search.isLoadingMore).toBe(true);
  await filter();
  await advance(SEARCH_DEBOUNCE_DELAY_MS);
  await act(() => pending.resolve(false));
  expect(search.searchResults?.results).toEqual(filtered.slice(0, PAGE_LIMIT));
  expect(search.searchResults?.page).toBe(0);
});
