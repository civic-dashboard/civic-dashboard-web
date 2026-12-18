import { TMMISAgendaItem } from '@/api/agendaItem';
import {
  DB,
  InsertRawContact,
  InsertRawVote,
  JsonArray,
} from '@/database/allDbTypes';
import { Kysely, sql } from 'kysely';

// Helpers for the database tests (*.db.test.ts). See vitest.db.config.ts.

// Clears every table except TagCategories, which comes from the seeds.
export const resetDatabase = async (db: Kysely<DB>) => {
  const { rows } = await sql<{ tablename: string }>`
    SELECT
      tablename
    FROM
      pg_tables
    WHERE
      schemaname = 'public'
      AND tablename NOT IN (
        'TagCategories',
        'kysely_migration',
        'kysely_migration_lock'
      )
  `.execute(db);
  await sql`TRUNCATE ${sql.join(rows.map(({ tablename }) => sql.table(tablename)))} RESTART IDENTITY`.execute(
    db,
  );
  await refreshViews(db);
};

// Same views, in the same order, as src/scripts/repopulateRawContactsAndVotes.ts.
export const refreshViews = async (db: Kysely<DB>) => {
  await sql`
    REFRESH MATERIALIZED VIEW "Contacts";

    REFRESH MATERIALIZED VIEW "Councillors";

    REFRESH MATERIALIZED VIEW "Mayors";

    REFRESH MATERIALIZED VIEW "Wards";

    REFRESH MATERIALIZED VIEW "Committees";

    REFRESH MATERIALIZED VIEW "AgendaItems";

    REFRESH MATERIALIZED VIEW "ProblemAgendaItems";

    REFRESH MATERIALIZED VIEW "Motions";

    REFRESH MATERIALIZED VIEW "Votes";

    REFRESH MATERIALIZED VIEW "CouncilMembers";
  `.execute(db);
};

export const agendaItem = (
  overrides: Partial<TMMISAgendaItem> = {},
): TMMISAgendaItem => ({
  id: '',
  termId: 8,
  agendaItemId: 1,
  councilAgendaItemId: 1,
  decisionBodyId: 2462,
  meetingId: 1,
  itemProcessId: 1,
  decisionBodyName: 'City Council',
  meetingDate: Date.UTC(2026, 0, 15, 15),
  reference: '2026.CC1.1',
  termYear: '2026',
  agendaCd: 'CC',
  meetingNumber: '1',
  itemStatus: 'ADOPTED',
  agendaItemTitle: 'Agenda item',
  agendaItemSummary: '<p>Summary</p>',
  subjectTerms: '',
  agendaItemAddress: [],
  ...overrides,
});

// Inserts rows directly, so read tests don't depend on insertAgendaItems.
export const insertAgendaItemRows = async (
  db: Kysely<DB>,
  items: TMMISAgendaItem[],
) => {
  // Stay under Postgres's limit of 65,535 parameters per query.
  const chunkSize = 1_000;
  for (let i = 0; i < items.length; i += chunkSize) {
    await db
      .insertInto('RawAgendaItemConsiderations')
      .values(
        items
          .slice(i, i + chunkSize)
          .map(({ id: _, agendaItemAddress, ...item }) => ({
            ...item,
            agendaItemAddress: agendaItemAddress as unknown as JsonArray,
          })),
      )
      .execute();
  }
};

let inputRowNumber = 0;

export const rawVote = (overrides: Partial<InsertRawVote> = {}) =>
  ({
    agendaItemNumber: '2026.CC1.1',
    agendaItemTitle: 'Agenda item',
    committeeName: 'City Council',
    committeeSlug: 'city-council',
    contactName: 'Ada Lovelace',
    contactSlug: 'ada-lovelace',
    dateTime: '2026-01-15 10:00 AM',
    inputRowNumber: inputRowNumber++,
    motionId: 'motion-1',
    motionType: 'Adopt Item',
    movedBy: null,
    result: 'Carried, 20-5',
    secondedBy: null,
    term: '2022-2026',
    vote: 'Yes',
    voteDescription: 'Majority Required',
    ...overrides,
  }) satisfies InsertRawVote;

export const rawContact = (overrides: Partial<InsertRawContact> = {}) =>
  ({
    contactName: 'Ada Lovelace',
    contactSlug: 'ada-lovelace',
    email: 'councillor_lovelace@toronto.ca',
    inputRowNumber: inputRowNumber++,
    photoUrl: null,
    primaryRole: 'Councillor',
    term: '2022-2026',
    wardId: '1',
    wardName: 'Etobicoke North',
    wardSlug: 'etobicoke-north',
    ...overrides,
  }) satisfies InsertRawContact;

// Motions, Votes, Contacts and Committees are materialized views over
// RawVotes and RawContacts, so they only change after a refresh.
export const insertVotesAndContacts = async (
  db: Kysely<DB>,
  { votes, contacts }: { votes: InsertRawVote[]; contacts: InsertRawContact[] },
) => {
  if (votes.length > 0) await db.insertInto('RawVotes').values(votes).execute();
  if (contacts.length > 0)
    await db.insertInto('RawContacts').values(contacts).execute();
  await refreshViews(db);
};
