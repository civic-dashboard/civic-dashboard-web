import { OpenDataClient } from '@/backend/open-data/OpenDataClient';
import { createDB } from '@/database/kyselyDb';
import { insertVotesAndContacts, rawContact, rawVote } from '@/database/testDb';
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

it('keeps existing votes when the votes CSV has only headers', async () => {
  const db = createDB();
  const vote = rawVote();
  await db.insertInto('RawVotes').values(vote).execute();
  vi.spyOn(OpenDataClient.prototype, 'showPackage').mockResolvedValue({
    result: { last_refreshed: '', resources: [resource] },
  });
  vi.spyOn(OpenDataClient.prototype, 'fetchDataset')
    .mockResolvedValueOnce(
      Readable.from([
        '_id,Email,Website,Locality,Province,Phone,District name,District ID,Primary role,First name,Last name,Photo URL,Address line 1,Address line 2,Postal code,Personal Website,Fax\n',
      ]),
    )
    .mockResolvedValueOnce(
      Readable.from([
        '_id,Term,Committee,Vote,Result,First Name,Last Name,Date/Time,Agenda Item #,Agenda Item Title,Motion Type,Vote Description\n',
      ]),
    );

  await expect
    .soft(RepopulateRawContactsAndVotes.run(db))
    .rejects.toThrow('No votes found in CSV');
  expect(await db.selectFrom('RawVotes').select('motionId').execute()).toEqual([
    { motionId: vote.motionId },
  ]);
});
