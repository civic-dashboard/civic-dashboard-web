import { OpenDataClient } from '@/backend/open-data/OpenDataClient';
import { createDB } from '@/database/kyselyDb';
import { insertVotesAndContacts, rawContact, rawVote } from '@/database/testDb';
import { RepopulateRawContactsAndVotes } from '@/scripts/repopulateRawContactsAndVotes';
import { Readable } from 'node:stream';
import { afterEach, expect, it, vi } from 'vitest';

afterEach(() => vi.restoreAllMocks());

it('keeps the latest email for each returning councillor', async () => {
  const db = createDB();
  const current = Array.from({ length: 26 }, (_, i) => ({
    contactSlug: `person-${i}`,
    email: `current-${i}@example.org`,
  }));
  const contacts = current.flatMap(({ contactSlug, email }) => [
    rawContact({ contactSlug, term: '2018-2022', email: 'old@example.org' }),
    rawContact({ contactSlug, term: '2022-2026', email }),
  ]);
  await insertVotesAndContacts(db, { contacts, votes: [] });
  const rows = await db
    .selectFrom('Contacts')
    .select(['contactSlug', 'email'])
    .execute();
  expect(rows).toEqual(expect.arrayContaining(current));
});

const resource = {
  id: 'votes',
  name: 'Votes 2022-2026',
  format: 'CSV',
  url: 'https://example.test/votes.csv',
  is_preview: false,
};

const votesHeader =
  '_id,Term,Committee,Vote,Result,First Name,Last Name,Date/Time,Agenda Item #,Agenda Item Title,Motion Type,Vote Description\n';
const votesCsv =
  votesHeader +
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

const contactsHeader =
  '_id,First name,Last name,Email,Primary role,District name,District ID,Photo URL,Website,Locality,Province,Phone,Address line 1,Address line 2,Postal code,Personal Website,Fax\n';

function mockImport({
  newContactsCsv,
  pastVotesCsv = votesCsv,
  newVotesCsv,
}: {
  newContactsCsv?: string;
  pastVotesCsv?: string;
  newVotesCsv?: string;
} = {}) {
  const newVotes = {
    ...resource,
    name: 'Votes 2026-2030',
    url: 'https://example.test/new-votes.csv',
  };
  const voteResources =
    newVotesCsv === undefined ? [resource] : [newVotes, resource];
  const newTerm = {
    ...resource,
    name: 'Contacts 2026-2030',
    url: 'https://example.test/new-contacts.csv',
  };
  const contacts = {
    ...resource,
    name: 'Contacts 2022-2026',
    url: 'https://example.test/contacts.csv',
  };
  const contactResources =
    newContactsCsv === undefined ? [contacts] : [contacts, newTerm];
  const contactsCsv =
    contactsHeader +
    '1,Ada,Lovelace,updated@example.test,Councillor,Etobicoke North,1,https://example.test/photo.jpg,,,,,,,,,\n';
  vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response());
  vi.spyOn(OpenDataClient.prototype, 'showPackage').mockImplementation(
    async (key) => ({
      result: {
        last_refreshed: '',
        resources: key === 'contacts' ? contactResources : voteResources,
      },
    }),
  );
  vi.spyOn(OpenDataClient.prototype, 'fetchDataset').mockImplementation(
    async (url) => {
      if (url === newTerm.url) return Readable.from([newContactsCsv]);
      if (url === newVotes.url) return Readable.from([newVotesCsv]);
      if (url === resource.url) return Readable.from([pastVotesCsv]);
      if (url === contacts.url) return Readable.from([contactsCsv]);
      throw new Error(`Unexpected dataset URL ${url}`);
    },
  );
}

it('keeps the directory when the current contacts CSV has only headers', async () => {
  const db = createDB();
  const contact = rawContact({ term: '2026-2030' });
  await insertVotesAndContacts(db, { contacts: [contact], votes: [] });
  mockImport({ newContactsCsv: contactsHeader });

  await expect
    .soft(RepopulateRawContactsAndVotes.run(db))
    .rejects.toThrow('No usable contacts in CSV for term 2026-2030');
  const directory = db.selectFrom('CouncilMembers').select('contactSlug');
  expect(await directory.execute()).toEqual([
    { contactSlug: contact.contactSlug },
  ]);
});

it.each([
  { contents: 'only headers', rows: '' },
  {
    contents: 'only vacancies',
    rows: '1,,,,Councillor,Etobicoke North,1,,,,,,,,,,\n',
  },
])(
  'refreshes contacts and votes when a new term has $contents',
  async ({ rows }) => {
    const db = createDB();
    await insertVotesAndContacts(db, {
      contacts: [rawContact()],
      votes: [rawVote({ vote: 'No' })],
    });
    mockImport({ newContactsCsv: contactsHeader + rows });

    await RepopulateRawContactsAndVotes.run(db);

    expect(
      await db.selectFrom('RawContacts').select(['term', 'email']).execute(),
    ).toEqual([{ term: '2022-2026', email: 'updated@example.test' }]);
    expect(await db.selectFrom('RawVotes').select('vote').execute()).toEqual([
      { vote: 'Yes' },
    ]);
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
  mockImport();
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

it('refreshes contacts and past votes when a new term has only voting headers', async () => {
  const db = createDB();
  await insertVotesAndContacts(db, {
    contacts: [rawContact()],
    votes: [rawVote({ vote: 'No' })],
  });
  mockImport({ newVotesCsv: votesHeader });

  await RepopulateRawContactsAndVotes.run(db);

  expect(await db.selectFrom('RawContacts').select('email').execute()).toEqual([
    { email: 'updated@example.test' },
  ]);
  expect(
    await db.selectFrom('RawVotes').select(['term', 'vote']).execute(),
  ).toEqual([{ term: '2022-2026', vote: 'Yes' }]);
});

it.each([
  {
    term: '2022-2026',
    pastVotesCsv: votesHeader,
    newVotesCsv: votesCsv.replace('2022-2026', '2026-2030'),
  },
  { term: '2026-2030', pastVotesCsv: votesCsv, newVotesCsv: votesHeader },
])(
  'keeps existing votes when the votes CSV has only headers for term $term',
  async ({ term, pastVotesCsv, newVotesCsv }) => {
    const db = createDB();
    await insertVotesAndContacts(db, {
      contacts: [rawContact()],
      votes: [rawVote({ term })],
    });
    const contacts = db.selectFrom('RawContacts').selectAll();
    const votes = db.selectFrom('RawVotes').selectAll();
    const originalContacts = await contacts.execute();
    const originalVotes = await votes.execute();
    mockImport({ pastVotesCsv, newVotesCsv });

    await expect
      .soft(RepopulateRawContactsAndVotes.run(db))
      .rejects.toThrow(`No votes found in CSV for term ${term}`);
    expect(await contacts.execute()).toEqual(originalContacts);
    expect(await votes.execute()).toEqual(originalVotes);
  },
);
