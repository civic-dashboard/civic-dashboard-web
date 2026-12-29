import React, {
  createContext,
  Dispatch,
  SetStateAction,
  useCallback,
  useContext,
  useEffect,
  useState,
} from 'react';
import { fetchSearchResults, SearchOptions } from '@/logic/search';
import type { AgendaItemSearchResponse } from '@/app/api/agenda-item/search/route';
import { PAGE_LIMIT, SEARCH_DEBOUNCE_DELAY_MS } from '@/constants/search';

import { getStartOfToday } from '@/logic/date';

const RETRY_DELAYS_MS = [500, 1000];

type TimeRangeType = 'upcoming' | 'past';

type SearchContext = {
  searchOptions: SearchOptions;
  setSearchOptions: Dispatch<SetStateAction<SearchOptions>>;
  searchResults: AgendaItemSearchResponse | null;
  isLoadingMore: boolean;
  hasMoreSearchResults: boolean;
  getNextPage: () => void;
  searchFailed: boolean;
  retrySearch: () => void;
  timeRange: TimeRangeType;
  setTimeRange: (timeRange: TimeRangeType) => void;
};

const SearchContext = createContext<SearchContext | null>(null);

type Props = React.PropsWithChildren;
export function SearchProvider({ children }: Props) {
  const [searchOptions, setSearchOptions] = useState<SearchOptions>(() => {
    const startOfToday = getStartOfToday();

    return {
      textQuery: '',
      tags: [],
      decisionBodyIds: [],
      minimumDate: startOfToday,
    };
  });

  const [request, setRequest] = useState({ options: searchOptions, page: 0 });
  const [searchResults, setSearchResults] =
    useState<AgendaItemSearchResponse | null>(null);
  const [status, setStatus] = useState<'loading' | 'ready' | 'failed'>(
    'loading',
  );

  // Reset before the scroll observer can request a page using the previous filters.
  if (request.options !== searchOptions) {
    setRequest({ options: searchOptions, page: 0 });
    setSearchResults(null);
    setStatus('loading');
  }

  // Controlling time range of action items fetched
  const [timeRange, setTimeRangeState] = useState<TimeRangeType>('upcoming');

  // Setting search options based on time range
  const setTimeRange = useCallback((newTimeRange: TimeRangeType) => {
    setTimeRangeState(newTimeRange);
    const isPast = newTimeRange === 'past';
    const startOfToday = getStartOfToday();
    setSearchOptions((opts) => ({
      ...opts,
      minimumDate: isPast ? undefined : startOfToday,
      maximumDate: isPast ? new Date(startOfToday.getTime() - 1) : undefined,
    }));
  }, []);

  const hasMoreSearchResults =
    searchResults !== null &&
    (searchResults.page + 1) * searchResults.pageSize <
      searchResults.totalCount;

  const getNextPage = useCallback(() => {
    if (status === 'ready' && hasMoreSearchResults) {
      setStatus('loading');
      setRequest({ options: searchOptions, page: request.page + 1 });
    }
  }, [status, hasMoreSearchResults, searchOptions, request.page]);

  const retrySearch = useCallback(() => {
    if (status === 'failed') {
      setStatus('loading');
      setRequest({ ...request });
    }
  }, [status, request]);

  useEffect(() => {
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    const { options, page } = request;

    async function load(attempt = 0) {
      try {
        const response = await fetchSearchResults({
          options,
          pagination: { page, pageSize: PAGE_LIMIT },
          abortSignal: controller.signal,
        });
        if (controller.signal.aborted) return;
        setSearchResults((previous) =>
          page === 0 || !previous
            ? response
            : {
                ...response,
                results: [...previous.results, ...response.results],
              },
        );
        setStatus('ready');
      } catch (error) {
        if (controller.signal.aborted) return;
        if (attempt < RETRY_DELAYS_MS.length) {
          timer = setTimeout(() => load(attempt + 1), RETRY_DELAYS_MS[attempt]);
          return;
        }
        console.error(error);
        setStatus('failed');
      }
    }

    if (page === 0) {
      timer = setTimeout(() => load(), SEARCH_DEBOUNCE_DELAY_MS);
    } else {
      load();
    }
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [request]);

  return (
    <SearchContext.Provider
      value={{
        searchOptions,
        setSearchOptions,
        searchResults,
        searchFailed: status === 'failed',
        retrySearch,
        isLoadingMore: status === 'loading' && searchResults !== null,
        hasMoreSearchResults,
        getNextPage,
        timeRange,
        setTimeRange,
      }}
    >
      {children}
    </SearchContext.Provider>
  );
}

export const useSearch = () => {
  return useContext(SearchContext)!;
};
