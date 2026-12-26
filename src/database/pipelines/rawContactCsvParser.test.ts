import { formatContactCsvStream } from '@/database/pipelines/rawContactCsvParser';
import { Readable } from 'node:stream';
import { expect, it } from 'vitest';

it('rejects a missing First name column before filtering vacancies', async () => {
  const csv =
    '_id,Email,Website,Locality,Province,Phone,District name,District ID,Primary role,Last name,Photo URL,Address line 1,Address line 2,Postal code,Personal Website,Fax\n' +
    '1,lee@example.org,,,,,West,1,Councillor,Lee,,,,,,';
  const rows = formatContactCsvStream('2022-2026', Readable.from([csv]));
  await expect(Array.fromAsync(rows)).rejects.toThrow(
    'Missing column: firstName',
  );
});
