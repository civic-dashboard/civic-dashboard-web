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

const votesCsv =
  '_id,Term,Committee,Vote,Result,First Name,Last Name,Date/Time,Agenda Item #,Agenda Item Title,Motion Type,Vote Description\n' +
  '1,2022-2026,City Council,Yes,"Carried, 20-5",Ada,Lovelace,2026-01-15 10:00 AM,2026.CC1.1,Agenda item,Adopt Item,Majority Required\n';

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
      Readable.from([votesCsv]),
    );

    await expect
      .soft(RepopulateRawContactsAndVotes.run(db))
      .rejects.toThrow('No suitable contacts resources found');
    expect(await directory.execute()).toEqual(expected);
  },
);

it('keeps votes for a missing term while refreshing contacts and available votes', async () => {
  const db = createDB();
  const missingVote = rawVote({ term: '2026-2030' });
  await insertVotesAndContacts(db, {
    contacts: [rawContact()],
    votes: [rawVote({ vote: 'No' }), missingVote],
  });
  const storedVotes = db.selectFrom('RawVotes').selectAll();
  const preservedVote = await storedVotes
    .where('term', '=', missingVote.term)
    .executeTakeFirstOrThrow();
  const contacts = {
    ...resource,
    name: 'Contacts 2022-2026',
    url: 'https://example.test/contacts.csv',
  };
  const contactsCsv =
    '_id,First name,Last name,Email,Primary role,District name,District ID,Photo URL,Website,Locality,Province,Phone,Address line 1,Address line 2,Postal code,Personal Website,Fax\n' +
    '1,Ada,Lovelace,updated@example.test,Councillor,Etobicoke North,1,https://example.test/photo.jpg,,,,,,,,,\n';
  vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response());
  vi.spyOn(OpenDataClient.prototype, 'showPackage').mockImplementation(
    async (key) => ({
      result: {
        last_refreshed: '',
        resources: [key === 'contacts' ? contacts : resource],
      },
    }),
  );
  vi.spyOn(OpenDataClient.prototype, 'fetchDataset').mockImplementation(
    async (url) =>
      Readable.from([url === contacts.url ? contactsCsv : votesCsv]),
  );
  const logError = vi.spyOn(console, 'error').mockImplementation(() => {});

  await RepopulateRawContactsAndVotes.run(db);

  expect(logError).toHaveBeenCalledWith(
    'Missing voting resource for term 2026-2030',
  );
  expect(await storedVotes.orderBy('term').execute()).toEqual([
    expect.objectContaining({ term: '2022-2026', vote: 'Yes' }),
    preservedVote,
  ]);
  expect(await db.selectFrom('RawContacts').select('email').execute()).toEqual([
    { email: 'updated@example.test' },
  ]);
});
