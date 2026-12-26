import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, expect, it, vi } from 'vitest';
import { PostalCodeSearch } from '@/components/PostalCodeSearch';

let postalCode: string;
let cleanup: () => void;

// Server rendering skips effects, so simulate the input and effect cleanup.
vi.mock('react', async (importOriginal) => ({
  ...(await importOriginal<typeof import('react')>()),
  useState: (initial: unknown) => [
    initial === '' ? postalCode : initial,
    vi.fn(),
  ],
  useEffect: (effect: () => () => void) => {
    cleanup = effect();
  },
}));

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it('ignores a five-character response arriving after the full postal code', async () => {
  vi.useFakeTimers();
  vi.stubGlobal('window', globalThis);
  const first = Promise.withResolvers<Response>();
  vi.stubGlobal(
    'fetch',
    vi
      .fn()
      .mockReturnValueOnce(first.promise)
      .mockResolvedValueOnce(Response.json({ wardIds: ['2'] })),
  );
  const onWardsFound = vi.fn();
  const search = <PostalCodeSearch onWardsFound={onWardsFound} />;

  postalCode = 'M2N7H';
  renderToStaticMarkup(search);
  await vi.advanceTimersByTimeAsync(400);
  cleanup();
  postalCode = 'M2N7H5';
  renderToStaticMarkup(search);
  await vi.advanceTimersByTimeAsync(400);
  expect(onWardsFound).toHaveBeenCalledWith(['2']);

  first.resolve(Response.json({ wardIds: ['1', '2'] }));
  await vi.advanceTimersByTimeAsync(0);
  expect(onWardsFound).toHaveBeenCalledTimes(1);
});
