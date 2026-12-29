import { Readable } from 'node:stream';
import { expect, test, vi } from 'vitest';
import { formatContactCsvStream } from '@/database/pipelines/rawContactCsvParser';

vi.mock('@/logic/sanitize', () => ({ validateUrl: async () => true }));

test('returns each contact once across a full batch and a leftover row', async () => {
  const ids = Array.from({ length: 27 }, (_, i) => String(i + 1));
  const csv = [
    '_id,Email,District name,District ID,Primary role,First name,Last name,Photo URL,Website,Locality,Province,Phone,Address line 1,Address line 2,Postal code,Personal Website,Fax',
    ...ids.map(
      (id) =>
        `${id},p${id}@example.org,Ward ${id},${id},Councillor,Sam,Test${id},https://example.org/${id}.jpg,,,,,,,,,`,
    ),
  ].join('\n');
  const rows = formatContactCsvStream('2022-2026', Readable.from([csv]));
  const actual = [];
  for await (const row of rows) actual.push(row.inputRowNumber);
  expect(actual).toEqual(ids);
});

test('rejects a missing First name column before filtering vacancies', async () => {
  const csv =
    '_id,Email,Website,Locality,Province,Phone,District name,District ID,Primary role,Last name,Photo URL,Address line 1,Address line 2,Postal code,Personal Website,Fax\n' +
    '1,lee@example.org,,,,,West,1,Councillor,Lee,,,,,,';
  const rows = formatContactCsvStream('2022-2026', Readable.from([csv]));
  await expect(Array.fromAsync(rows)).rejects.toThrow(
    'Missing column: firstName',
  );
});
