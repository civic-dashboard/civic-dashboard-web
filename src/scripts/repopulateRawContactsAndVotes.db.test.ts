import { OpenDataClient } from '@/backend/open-data/OpenDataClient';
import { createDB } from '@/database/kyselyDb';
import { insertVotesAndContacts, rawContact } from '@/database/testDb';
import { RepopulateRawContactsAndVotes } from '@/scripts/repopulateRawContactsAndVotes';
import { Readable } from 'node:stream';
import { afterEach, expect, it, vi } from 'vitest';

afterEach(() => vi.restoreAllMocks());

const resource = {
  id: 'votes',
  name: 'Votes 2022-2026',
  format: 'CSV',
  url: 'https://example.test/votes.csv',
  is_preview: false,
};

it.each([
  { feed: 'empty', resources: [] },
  { feed: 'preview-only', resources: [{ ...resource, is_preview: true }] },
])(
  'keeps the directory when the contacts list is $feed',
  async ({ resources }) => {
    const db = createDB();
    const contact = rawContact();
    await insertVotesAndContacts(db, { contacts: [contact], votes: [] });
    const directory = db.selectFrom('CouncilMembers').select('contactSlug');
    const expected = [{ contactSlug: contact.contactSlug }];
    expect(await directory.execute()).toEqual(expected);

    vi.spyOn(OpenDataClient.prototype, 'showPackage').mockImplementation(
      async (key) => ({
        result: {
          last_refreshed: '',
          resources: key === 'contacts' ? resources : [resource],
        },
      }),
    );
    vi.spyOn(OpenDataClient.prototype, 'fetchDataset').mockResolvedValue(
      Readable.from([
        '_id,Term,Committee,Vote,Result,First Name,Last Name,Date/Time,Agenda Item #,Agenda Item Title,Motion Type,Vote Description\n' +
          '1,2022-2026,City Council,Yes,"Carried, 20-5",Ada,Lovelace,2026-01-15 10:00 AM,2026.CC1.1,Agenda item,Adopt Item,Majority Required\n',
      ]),
    );

    await expect
      .soft(RepopulateRawContactsAndVotes.run(db))
      .rejects.toThrow('No suitable contacts resources found');
    expect(await directory.execute()).toEqual(expected);
  },
);
