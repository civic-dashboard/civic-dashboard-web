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

const contactsHeader =
  '_id,Email,Website,Locality,Province,Phone,District name,District ID,Primary role,First name,Last name,Photo URL,Address line 1,Address line 2,Postal code,Personal Website,Fax\n';
const votesHeader =
  '_id,Term,Committee,Vote,Result,First Name,Last Name,Date/Time,Agenda Item #,Agenda Item Title,Motion Type,Vote Description\n';
const voteRow =
  '1,2022-2026,City Council,Yes,"Carried, 20-5",Ada,Lovelace,2026-01-15 10:00 AM,2026.CC1.1,Agenda item,Adopt Item,Majority Required\n';
const newTermVoteRow =
  '1,2026-2030,City Council,No,"Lost, 5-20",Grace,Hopper,2027-01-15 10:00 AM,2027.CC1.1,New item,Adopt Item,Majority Required\n';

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
      Readable.from([votesHeader + voteRow]),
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
    .mockResolvedValueOnce(Readable.from([contactsHeader]))
    .mockResolvedValueOnce(Readable.from([votesHeader]));

  await expect
    .soft(RepopulateRawContactsAndVotes.run(db))
    .rejects.toThrow('No votes found in CSV');
  expect(await db.selectFrom('RawVotes').select('motionId').execute()).toEqual([
    { motionId: vote.motionId },
  ]);
});

const newTerm = {
  ...resource,
  name: 'Votes 2026-2030',
  url: 'https://example.test/new-votes.csv',
};

function mockTermFiles(rows: { '2022-2026'?: string; '2026-2030': string }) {
  const votes =
    rows['2022-2026'] === undefined ? [newTerm] : [newTerm, resource];
  const contacts = {
    ...resource,
    name: 'Contacts 2026-2030',
    url: 'https://example.test/contacts.csv',
  };
  vi.spyOn(OpenDataClient.prototype, 'showPackage').mockImplementation(
    async (key) => ({
      result: {
        last_refreshed: '',
        resources: key === 'contacts' ? [contacts] : votes,
      },
    }),
  );
  vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response());
  return vi
    .spyOn(OpenDataClient.prototype, 'fetchDataset')
    .mockImplementation(async (url) => {
      if (url === contacts.url) {
        return Readable.from([
          contactsHeader +
            '1,grace@example.test,,Toronto,ON,,Etobicoke North,1,Councillor,Grace,Hopper,https://example.test/photo.jpg,,,,,\n',
        ]);
      }
      if (url === newTerm.url)
        return Readable.from([votesHeader + rows['2026-2030']]);
      if (url === resource.url)
        return Readable.from([votesHeader + rows['2022-2026']]);
      throw new Error(`Unexpected dataset URL ${url}`);
    });
}

it('imports contacts and past votes when a new term has only voting headers', async () => {
  const db = createDB();
  await db
    .insertInto('RawVotes')
    .values(rawVote({ vote: 'No' }))
    .execute();
  const fetchDataset = mockTermFiles({ '2022-2026': voteRow, '2026-2030': '' });

  await RepopulateRawContactsAndVotes.run(db);

  expect(fetchDataset).toHaveBeenCalledWith(newTerm.url);
  expect(
    await db
      .selectFrom('CouncilMembers')
      .select(['term', 'contactSlug'])
      .execute(),
  ).toEqual([{ term: '2026-2030', contactSlug: 'grace-hopper' }]);
  expect(
    await db.selectFrom('RawVotes').select(['term', 'vote']).execute(),
  ).toEqual([{ term: '2022-2026', vote: 'Yes' }]);
});

it('drops votes before the cutoff even when their CSV is missing', async () => {
  const db = createDB();
  await db
    .insertInto('RawVotes')
    .values(rawVote({ term: '2018-2022' }))
    .execute();
  mockTermFiles({ '2022-2026': voteRow, '2026-2030': '' });

  await RepopulateRawContactsAndVotes.run(db);

  expect(await db.selectFrom('RawVotes').select('term').execute()).toEqual([
    { term: '2022-2026' },
  ]);
});

it.each([
  {
    term: '2022-2026',
    rows: { '2026-2030': newTermVoteRow },
    error: 'Missing voting resource',
  },
  {
    term: '2022-2026',
    rows: { '2022-2026': '', '2026-2030': newTermVoteRow },
    error: 'No votes found in CSV',
  },
  {
    term: '2026-2030',
    rows: { '2022-2026': voteRow, '2026-2030': '' },
    error: 'No votes found in CSV',
  },
])(
  'rolls back contacts and votes on $error for term $term',
  async ({ term, rows, error }) => {
    const db = createDB();
    await insertVotesAndContacts(db, {
      contacts: [rawContact()],
      votes: [rawVote({ term })],
    });
    const contacts = db.selectFrom('RawContacts').selectAll();
    const votes = db.selectFrom('RawVotes').selectAll();
    const originalContacts = await contacts.execute();
    const originalVotes = await votes.execute();
    const fetchDataset = mockTermFiles(rows);

    await expect
      .soft(RepopulateRawContactsAndVotes.run(db))
      .rejects.toThrow(`${error} for term ${term}`);
    if ('2022-2026' in rows) {
      expect(fetchDataset).toHaveBeenCalledWith(newTerm.url);
    } else {
      expect(fetchDataset).not.toHaveBeenCalledWith(newTerm.url);
    }
    expect(await contacts.execute()).toEqual(originalContacts);
    expect(await votes.execute()).toEqual(originalVotes);
  },
);
