import { Address } from '@/api/agendaItem';
import { DB } from '@/database/allDbTypes';
import { createDB } from '@/database/kyselyDb';
import { createPostgres } from '@/database/psql';
import {
  acquireCategoryWriteLock,
  getAgendaItemByReference,
  getMotionsWithVotesByReference,
  getPendingConsiderationIds,
  getSubscribersToNotify,
  insertAgendaItems,
  insertAgendaItemSubjectTerms,
  processAgendaItemSubjectTerms,
  searchAgendaItems,
  setAgendaItemsToNotified,
  syncAgendaItemSubjectTermsAndCategories,
  updateAgendaItemCategories,
} from '@/database/queries/agendaItems';
import { subscribeToSearch } from '@/database/queries/subscriptions';
import {
  agendaItem,
  insertAgendaItemRows,
  insertVotesAndContacts,
  rawContact,
  rawVote,
} from '@/database/testDb';
import { SearchOptions, SearchPagination } from '@/logic/search';
import { Kysely, sql } from 'kysely';
import { PostgresJSDialect } from 'kysely-postgres-js';
import { describe, expect, it } from 'vitest';

const db = createDB();

const address: Address = {
  agendaItemId: 1,
  addressId: 10,
  city: 'Toronto',
  province: 'ON',
  country: 'Canada',
  latitude: 43.6532,
  longitude: -79.3832,
  fullAddress: '100 Queen St W',
};

const considerations = () =>
  db
    .selectFrom('RawAgendaItemConsiderations')
    .select([
      'reference',
      'meetingId',
      'agendaItemId',
      'agendaItemTitle',
      'notificationSent',
    ])
    .orderBy('reference')
    .orderBy('meetingId')
    .execute();

const subjectTerms = () =>
  db
    .selectFrom('AgendaItemSubjectTerms')
    .select([
      'agendaItemId',
      'subjectTermRaw',
      'subjectTermNormalized',
      'subjectTermSlug',
    ])
    .orderBy('agendaItemId')
    .orderBy('subjectTermSlug')
    .execute();

const categories = () =>
  db
    .selectFrom('AgendaItemCategories')
    .select(['agendaItemId', 'category'])
    .orderBy('agendaItemId')
    .orderBy('category')
    .execute();

describe('insertAgendaItems', () => {
  it('stores new items with notificationSent false and a search vector', async () => {
    await insertAgendaItems(db, [
      agendaItem({ agendaItemAddress: [address] }),
      agendaItem({ reference: '2026.CC1.2', agendaItemId: 2 }),
    ]);

    const rows = await db
      .selectFrom('RawAgendaItemConsiderations')
      .select([
        'reference',
        'notificationSent',
        'agendaItemAddress',
        'decisionAdvice',
        sql<boolean>`"textSearchVector" IS NOT NULL`.as('hasSearchVector'),
      ])
      .orderBy('reference')
      .execute();
    expect(rows).toEqual([
      {
        reference: '2026.CC1.1',
        notificationSent: false,
        agendaItemAddress: [address],
        decisionAdvice: null,
        hasSearchVector: true,
      },
      {
        reference: '2026.CC1.2',
        notificationSent: false,
        agendaItemAddress: [],
        decisionAdvice: null,
        hasSearchVector: true,
      },
    ]);
  });

  it.each([
    ['a higher agendaItemId', 'the new values', 6, 6, 'New title'],
    ['the same agendaItemId', 'the new values', 5, 5, 'New title'],
    ['a lower agendaItemId', 'the stored values', 4, 5, 'Old title'],
  ])(
    'on a repeat reference and meeting with %s, keeps %s',
    async (_, __, agendaItemId, expectedId, expectedTitle) => {
      await insertAgendaItems(db, [
        agendaItem({ agendaItemId: 5, agendaItemTitle: 'Old title' }),
      ]);

      await insertAgendaItems(db, [
        agendaItem({ agendaItemId, agendaItemTitle: 'New title' }),
      ]);

      expect(await considerations()).toEqual([
        {
          reference: '2026.CC1.1',
          meetingId: 1,
          agendaItemId: expectedId,
          agendaItemTitle: expectedTitle,
          notificationSent: false,
        },
      ]);
    },
  );

  it('keeps one row per meeting when the same item is considered again', async () => {
    await insertAgendaItems(db, [
      agendaItem({ meetingId: 1 }),
      agendaItem({ meetingId: 2, agendaItemId: 2 }),
    ]);

    expect(await considerations()).toMatchObject([
      { reference: '2026.CC1.1', meetingId: 1 },
      { reference: '2026.CC1.1', meetingId: 2 },
    ]);
  });

  it('stores a large batch of 1,000 items in one call', async () => {
    await insertAgendaItems(
      db,
      Array.from({ length: 1_000 }, (_, i) =>
        agendaItem({ reference: `2026.CC1.${i}`, agendaItemId: i }),
      ),
    );

    expect(await considerations()).toHaveLength(1_000);
  });
});

describe('insertAgendaItemSubjectTerms', () => {
  const term = (agendaItemId: number, slug: string, raw = slug) => ({
    agendaItemId,
    subjectTermRaw: raw,
    subjectTermNormalized: raw,
    subjectTermSlug: slug,
  });

  it('stores each term and returns how many rows it wrote', async () => {
    const count = await insertAgendaItemSubjectTerms(db, [
      term(1, 'housing'),
      term(1, 'parks'),
      term(2, 'housing'),
    ]);

    expect(count).toBe(3);
    expect(await subjectTerms()).toEqual([
      term(1, 'housing'),
      term(1, 'parks'),
      term(2, 'housing'),
    ]);
  });

  it('keeps the last copy of a term repeated in one call', async () => {
    const count = await insertAgendaItemSubjectTerms(db, [
      term(1, 'housing', 'first'),
      term(1, 'housing', 'last'),
    ]);

    expect(count).toBe(1);
    expect(await subjectTerms()).toEqual([term(1, 'housing', 'last')]);
  });

  it('updates the raw and normalized text of a term that is already stored', async () => {
    await insertAgendaItemSubjectTerms(db, [term(1, 'housing', 'old')]);

    const count = await insertAgendaItemSubjectTerms(db, [
      term(1, 'housing', 'new'),
    ]);

    expect(count).toBe(1);
    expect(await subjectTerms()).toEqual([term(1, 'housing', 'new')]);
  });

  it('rolls back the whole batch when one row fails', async () => {
    await insertAgendaItemSubjectTerms(db, [term(1, 'housing')]);

    await expect(
      insertAgendaItemSubjectTerms(db, [
        term(1, 'housing', 'changed'),
        term(2, 'parks'),
        // agendaItemId is an INT column, so this row fails.
        term(2 ** 31, 'bikes'),
      ]),
    ).rejects.toThrow();

    expect(await subjectTerms()).toEqual([term(1, 'housing')]);
  });
});

describe('updateAgendaItemCategories', () => {
  // Slugs and categories come from the seeded TagCategories table.
  const insertTerms = () =>
    insertAgendaItemSubjectTerms(
      db,
      [
        [1, 'housing'],
        [1, 'affordable-housing'],
        [1, 'cycling'],
        [1, 'not-a-tag'],
        [2, 'parks'],
      ].map(([agendaItemId, slug]) => ({
        agendaItemId: agendaItemId as number,
        subjectTermRaw: slug as string,
        subjectTermNormalized: slug as string,
        subjectTermSlug: slug as string,
      })),
    );

  it('adds one category per matching tag, only for the given items', async () => {
    await insertTerms();

    const count = await updateAgendaItemCategories(db, [1]);

    expect(count).toBe(2);
    expect(await categories()).toEqual([
      { agendaItemId: 1, category: 'bikes' },
      { agendaItemId: 1, category: 'housing' },
    ]);
  });

  it('updates every item when no ids are given', async () => {
    await insertTerms();

    expect(await updateAgendaItemCategories(db)).toBe(3);
    expect(await categories()).toEqual([
      { agendaItemId: 1, category: 'bikes' },
      { agendaItemId: 1, category: 'housing' },
      { agendaItemId: 2, category: 'parks' },
    ]);
  });

  it('leaves out terms that could not be classified', async () => {
    const unclassified = {
      category: 'Uncategorized',
      tagRaw: 'not-a-tag',
      tagNormalized: 'not-a-tag',
      tagSlug: 'not-a-tag',
    };
    await db.insertInto('TagCategories').values(unclassified).execute();
    try {
      await insertTerms();
      await updateAgendaItemCategories(db, [1]);

      expect(await categories()).toEqual([
        { agendaItemId: 1, category: 'bikes' },
        { agendaItemId: 1, category: 'housing' },
      ]);
    } finally {
      await db
        .deleteFrom('TagCategories')
        .where('category', '=', 'Uncategorized')
        .execute();
    }
  });

  it('does nothing for an empty list of ids', async () => {
    await insertTerms();

    expect(await updateAgendaItemCategories(db, [])).toBe(0);
    expect(await categories()).toEqual([]);
  });

  it('adds nothing on a second run', async () => {
    await insertTerms();
    await updateAgendaItemCategories(db);

    expect(await updateAgendaItemCategories(db)).toBe(0);
    expect(await categories()).toHaveLength(3);
  });

  it('removes categories whose subject terms are no longer present', async () => {
    await insertTerms();
    await updateAgendaItemCategories(db);
    await db
      .deleteFrom('AgendaItemSubjectTerms')
      .where('agendaItemId', '=', 1)
      .where('subjectTermSlug', '=', 'cycling')
      .execute();

    await updateAgendaItemCategories(db, [1]);

    expect(await categories()).toEqual([
      { agendaItemId: 1, category: 'housing' },
      { agendaItemId: 2, category: 'parks' },
    ]);
  });
});

describe('syncAgendaItemSubjectTermsAndCategories', () => {
  it('removes terms and categories that an item no longer has', async () => {
    await syncAgendaItemSubjectTermsAndCategories(db, [
      { agendaItemId: 1, subjectTerms: 'housing; cycling' },
      { agendaItemId: 2, subjectTerms: 'parks' },
    ]);

    // Remove cycling from item 1; item 2 is outside this batch.
    await syncAgendaItemSubjectTermsAndCategories(db, [
      { agendaItemId: 1, subjectTerms: 'housing' },
    ]);

    expect(await subjectTerms()).toEqual([
      {
        agendaItemId: 1,
        subjectTermRaw: 'housing',
        subjectTermNormalized: 'housing',
        subjectTermSlug: 'housing',
      },
      {
        agendaItemId: 2,
        subjectTermRaw: 'parks',
        subjectTermNormalized: 'parks',
        subjectTermSlug: 'parks',
      },
    ]);
    expect(await categories()).toEqual([
      { agendaItemId: 1, category: 'housing' },
      { agendaItemId: 2, category: 'parks' },
    ]);
  });

  it('clears all terms and categories when subjectTerms becomes empty', async () => {
    await syncAgendaItemSubjectTermsAndCategories(db, [
      { agendaItemId: 1, subjectTerms: 'housing; cycling' },
    ]);

    const result = await syncAgendaItemSubjectTermsAndCategories(db, [
      { agendaItemId: 1, subjectTerms: '' },
    ]);

    expect(result).toEqual({ subjectTermsCount: 0, categoriesCount: 0 });
    expect(await subjectTerms()).toEqual([]);
    expect(await categories()).toEqual([]);
  });
});

describe('processAgendaItemSubjectTerms', () => {
  it('rebuilds subject terms and categories from the stored items', async () => {
    await insertAgendaItemRows(db, [
      agendaItem({ agendaItemId: 1, subjectTerms: 'housing; cycling' }),
      agendaItem({
        reference: '2026.CC1.2',
        agendaItemId: 2,
        subjectTerms: '',
      }),
    ]);
    // Left over from an earlier run, and no longer in the item's subjectTerms.
    await insertAgendaItemSubjectTerms(db, [
      {
        agendaItemId: 1,
        subjectTermRaw: 'parks',
        subjectTermNormalized: 'parks',
        subjectTermSlug: 'parks',
      },
    ]);
    await updateAgendaItemCategories(db);

    await processAgendaItemSubjectTerms(db);

    expect(await subjectTerms()).toEqual([
      {
        agendaItemId: 1,
        subjectTermRaw: 'cycling',
        subjectTermNormalized: 'cycling',
        subjectTermSlug: 'cycling',
      },
      {
        agendaItemId: 1,
        subjectTermRaw: 'housing',
        subjectTermNormalized: 'housing',
        subjectTermSlug: 'housing',
      },
    ]);
    expect(await categories()).toEqual([
      { agendaItemId: 1, category: 'bikes' },
      { agendaItemId: 1, category: 'housing' },
    ]);
  });

  it('processes every item when there are more than one batch of 2,500', async () => {
    await insertAgendaItemRows(
      db,
      Array.from({ length: 2_501 }, (_, i) =>
        agendaItem({
          reference: `2026.CC1.${i}`,
          agendaItemId: i,
          subjectTerms: 'housing',
        }),
      ),
    );

    await processAgendaItemSubjectTerms(db);

    expect(await subjectTerms()).toHaveLength(2_501);
    expect(await categories()).toHaveLength(2_501);
  });

  it('leaves the previous subject terms and categories intact when a rebuild fails mid-run', async () => {
    await insertAgendaItemRows(db, [
      agendaItem({ agendaItemId: 1, subjectTerms: 'housing' }),
      agendaItem({
        reference: '2026.CC1.2',
        agendaItemId: 2,
        subjectTerms: 'cycling',
      }),
    ]);
    await processAgendaItemSubjectTerms(db);

    const beforeTerms = await subjectTerms();
    const beforeCategories = await categories();

    // Force a failure after DELETE runs inside the rebuild transaction by
    // raising an exception on insert for agendaItemId = 2.
    await sql
      .raw(
        `
        CREATE OR REPLACE FUNCTION fail_on_item_2() RETURNS TRIGGER AS $$
        BEGIN
          IF NEW."agendaItemId" = 2 THEN
            RAISE EXCEPTION 'forced rebuild failure';
          END IF;
          RETURN NEW;
        END;
        $$ LANGUAGE plpgsql;

        CREATE TRIGGER trg_fail_on_item_2
          BEFORE INSERT ON "AgendaItemSubjectTerms"
          FOR EACH ROW EXECUTE FUNCTION fail_on_item_2();
      `,
      )
      .execute(db);

    try {
      await expect(processAgendaItemSubjectTerms(db)).rejects.toThrow(
        'forced rebuild failure',
      );
    } finally {
      await sql`
        DROP TRIGGER IF EXISTS trg_fail_on_item_2 ON "AgendaItemSubjectTerms";

        DROP FUNCTION IF EXISTS fail_on_item_2 ();
      `.execute(db);
    }

    expect(await subjectTerms()).toEqual(beforeTerms);
    expect(await categories()).toEqual(beforeCategories);
  });

  it('keeps old rows visible to readers and serializes concurrent hourly updates', async () => {
    await insertAgendaItemRows(db, [
      agendaItem({ agendaItemId: 1, subjectTerms: 'housing' }),
    ]);
    await processAgendaItemSubjectTerms(db);

    const createIsolatedDb = () =>
      new Kysely<DB>({
        dialect: new PostgresJSDialect({ postgres: createPostgres() }),
      });
    const readerDb = createIsolatedDb();
    const updaterDb = createIsolatedDb();
    let releaseRebuild!: () => void;
    const rebuildLocked = new Promise<void>((resolve) => {
      releaseRebuild = resolve;
    });
    let markLockHeld!: () => void;
    const lockHeld = new Promise<void>((resolve) => {
      markLockHeld = resolve;
    });

    try {
      const rebuildPromise = db.transaction().execute(async (trx) => {
        await acquireCategoryWriteLock(trx);
        await trx.deleteFrom('AgendaItemCategories').execute();
        await trx.deleteFrom('AgendaItemSubjectTerms').execute();
        markLockHeld();
        await rebuildLocked;
        await processAgendaItemSubjectTerms(trx);
      });

      await lockHeld;

      // Reader on another connection is not blocked and still sees the old rows.
      const midRunRows = await readerDb
        .selectFrom('AgendaItemCategories as aic')
        .innerJoin(
          'AgendaItemSubjectTerms as atst',
          'atst.agendaItemId',
          'aic.agendaItemId',
        )
        .select(['aic.agendaItemId', 'aic.category', 'atst.subjectTermSlug'])
        .execute();
      expect(midRunRows).toEqual([
        { agendaItemId: 1, category: 'housing', subjectTermSlug: 'housing' },
      ]);

      // Start a concurrent hourly update without manually acquiring the lock,
      // proving syncAgendaItemSubjectTermsAndCategories serializes behind it.
      let updaterFinished = false;
      const updatePromise = insertAgendaItemRows(updaterDb, [
        agendaItem({
          reference: '2026.CC1.2',
          agendaItemId: 2,
          subjectTerms: 'parks',
        }),
      ])
        .then(() =>
          syncAgendaItemSubjectTermsAndCategories(updaterDb, [
            { agendaItemId: 2, subjectTerms: 'parks' },
          ]),
        )
        .then(() => {
          updaterFinished = true;
        });

      await new Promise((resolve) => setTimeout(resolve, 100));
      expect(updaterFinished).toBe(false);

      releaseRebuild();
      await Promise.all([rebuildPromise, updatePromise]);

      expect(await categories()).toEqual([
        { agendaItemId: 1, category: 'housing' },
        { agendaItemId: 2, category: 'parks' },
      ]);
      expect(await subjectTerms()).toHaveLength(2);
    } finally {
      releaseRebuild();
      await readerDb.destroy();
      await updaterDb.destroy();
    }
  });
});

describe('setAgendaItemsToNotified', () => {
  it('marks every pending item as notified', async () => {
    await insertAgendaItemRows(db, [
      agendaItem(),
      agendaItem({ reference: '2026.CC1.2', agendaItemId: 2 }),
    ]);
    await db
      .updateTable('RawAgendaItemConsiderations')
      .set('notificationSent', true)
      .where('reference', '=', '2026.CC1.2')
      .execute();

    await setAgendaItemsToNotified(db, await getPendingConsiderationIds(db));

    expect(await considerations()).toMatchObject([
      { reference: '2026.CC1.1', notificationSent: true },
      { reference: '2026.CC1.2', notificationSent: true },
    ]);
  });

  it('does nothing when there are no items', async () => {
    await expect(setAgendaItemsToNotified(db, [])).resolves.toBeUndefined();
  });
});

describe('getAgendaItemByReference', () => {
  it('returns the most recent consideration of the item', async () => {
    await insertAgendaItemRows(db, [
      agendaItem({
        meetingId: 1,
        meetingDate: Date.UTC(2025, 11, 1),
        agendaItemTitle: 'Deferred',
      }),
      agendaItem({
        meetingId: 2,
        agendaItemId: 2,
        meetingDate: Date.UTC(2026, 0, 15),
        agendaItemTitle: 'Adopted',
        agendaItemAddress: [address],
      }),
    ]);

    expect(await getAgendaItemByReference(db, '2026.CC1.1')).toMatchObject({
      reference: '2026.CC1.1',
      meetingId: 2,
      meetingDate: Date.UTC(2026, 0, 15),
      agendaItemTitle: 'Adopted',
      agendaItemAddress: [address],
    });
  });

  it('returns undefined for an unknown reference', async () => {
    await insertAgendaItemRows(db, [agendaItem()]);

    expect(await getAgendaItemByReference(db, '2026.XX9.9')).toBeUndefined();
  });
});

describe('getMotionsWithVotesByReference', () => {
  const contacts = [
    rawContact(),
    rawContact({
      contactName: 'Grace Hopper',
      contactSlug: 'grace-hopper',
      photoUrl: 'https://example.com/grace.jpg',
    }),
    rawContact({ contactName: 'Alan Turing', contactSlug: 'alan-turing' }),
  ];

  const motionVotes = (
    motion: Partial<Parameters<typeof rawVote>[0]>,
    values: [string, string][],
  ) =>
    values.map(([contactSlug, vote]) =>
      rawVote({
        ...motion,
        contactSlug,
        contactName: contactSlug,
        vote,
      }),
    );

  it('keeps a vote and voter name when the profile is missing', async () => {
    const result = 'Carried, 2-0';
    await insertVotesAndContacts(db, {
      contacts: [rawContact()],
      votes: [
        rawVote({ result }),
        rawVote({ result, contactName: 'Grace Hopper', contactSlug: 'grace' }),
      ],
    });

    const [motion] = await getMotionsWithVotesByReference(db, '2026.CC1.1');
    expect(motion).toMatchObject({
      yesVotes: 2,
      noVotes: 0,
      votes: [
        { contactSlug: 'ada-lovelace', value: 'Yes' },
        { contactName: 'Grace Hopper', contactSlug: null, value: 'Yes' },
      ],
    });
  });

  it('returns each motion, newest first, with its votes sorted by name', async () => {
    await insertVotesAndContacts(db, {
      contacts,
      votes: [
        ...motionVotes(
          {
            motionId: 'motion-1',
            dateTime: '2026-01-15 10:00 AM',
            result: 'Carried, 2-1',
          },
          [
            ['ada-lovelace', 'Yes'],
            ['grace-hopper', 'Yes'],
            ['alan-turing', 'No'],
          ],
        ),
        ...motionVotes(
          {
            motionId: 'motion-2',
            motionType: 'Amend Item',
            dateTime: '2026-01-15 11:00 AM',
            result: 'Lost, 1-2',
          },
          [
            ['ada-lovelace', 'Yes'],
            ['grace-hopper', 'No'],
            ['alan-turing', 'No'],
          ],
        ),
        // A different item, which must not appear.
        rawVote({ agendaItemNumber: '2026.CC1.2', motionId: 'motion-3' }),
      ],
    });

    const motions = await getMotionsWithVotesByReference(db, '2026.CC1.1');

    expect(motions).toEqual([
      {
        motionId: 'motion-2',
        motionType: 'Amend Item',
        voteDescription: 'Majority Required',
        dateTime: '2026-01-15 11:00 AM',
        result: 'Lost, 1-2',
        resultKind: 'Lost',
        yesVotes: 1,
        noVotes: 2,
        committeeName: 'City Council',
        votes: [
          {
            motionId: 'motion-2',
            contactName: 'Ada Lovelace',
            contactSlug: 'ada-lovelace',
            photoUrl: null,
            value: 'Yes',
          },
          {
            motionId: 'motion-2',
            contactName: 'Alan Turing',
            contactSlug: 'alan-turing',
            photoUrl: null,
            value: 'No',
          },
          {
            motionId: 'motion-2',
            contactName: 'Grace Hopper',
            contactSlug: 'grace-hopper',
            photoUrl: 'https://example.com/grace.jpg',
            value: 'No',
          },
        ],
      },
      expect.objectContaining({
        motionId: 'motion-1',
        resultKind: 'Carried',
        yesVotes: 2,
        noVotes: 1,
        votes: [
          expect.objectContaining({
            contactSlug: 'ada-lovelace',
            value: 'Yes',
          }),
          expect.objectContaining({ contactSlug: 'alan-turing', value: 'No' }),
          expect.objectContaining({
            contactSlug: 'grace-hopper',
            value: 'Yes',
          }),
        ],
      }),
    ]);
  });

  it('returns an empty list for an unknown reference', async () => {
    await insertVotesAndContacts(db, { contacts, votes: [rawVote()] });

    expect(await getMotionsWithVotesByReference(db, '2026.XX9.9')).toEqual([]);
  });

  it('leaves out an item whose vote records disagree on the result', async () => {
    await insertVotesAndContacts(db, {
      contacts,
      votes: [
        rawVote({ result: 'Carried, 2-1' }),
        rawVote({ contactSlug: 'grace-hopper', result: 'Lost, 1-2' }),
      ],
    });

    expect(await getMotionsWithVotesByReference(db, '2026.CC1.1')).toEqual([]);
  });
});

describe('searchAgendaItems', () => {
  const bikeLanes = agendaItem({
    reference: '2026.CC1.1',
    agendaItemId: 1,
    meetingId: 1,
    meetingDate: Date.UTC(2026, 0, 15),
    agendaItemTitle: 'Bike lanes on Bloor Street',
    agendaItemSummary: '<p>Install protected bicycle lanes.</p>',
  });
  const housingPlan = agendaItem({
    reference: '2026.EX1.2',
    agendaItemId: 2,
    meetingId: 2,
    decisionBodyId: 2560,
    decisionBodyName: 'Executive Committee',
    meetingDate: Date.UTC(2026, 1, 10),
    agendaItemTitle: 'Affordable housing plan',
    agendaItemSummary: '<p>Build more public housing.</p>',
  });
  const dogPark = agendaItem({
    reference: '2022.CC50.3',
    agendaItemId: 3,
    meetingId: 3,
    termId: 7,
    meetingDate: Date.UTC(2022, 6, 1),
    agendaItemTitle: 'Off-leash area in High Park',
    agendaItemSummary: '<p>Create a new dog park.</p>',
  });
  // An earlier consideration of bikeLanes. Search only uses the latest one.
  const bikeLanesDeferred = agendaItem({
    reference: '2026.CC1.1',
    agendaItemId: 0,
    meetingId: 0,
    meetingDate: Date.UTC(2025, 11, 1),
    agendaItemTitle: 'Bike lanes on Bloor Street (deferred)',
  });

  const insertItems = () =>
    insertAgendaItemRows(db, [
      bikeLanes,
      housingPlan,
      dogPark,
      bikeLanesDeferred,
    ]);

  const search = async (
    options: Partial<SearchOptions> = {},
    pagination: Partial<SearchPagination> = {},
  ) => {
    const result = await searchAgendaItems(db, {
      options: {
        textQuery: '',
        tags: [],
        decisionBodyIds: [],
        termId: undefined,
        sortBy: 'date',
        sortDirection: 'ascending',
        minimumDate: undefined,
        maximumDate: undefined,
        ...options,
      },
      pagination: { page: 0, pageSize: 10, ...pagination },
    });
    return {
      ...result,
      totalCount: Number(result.totalCount),
      references: result.results.map((item) => item.reference),
    };
  };

  it('returns the latest consideration of every item, oldest first', async () => {
    await insertItems();

    const result = await search();

    expect(result.totalCount).toBe(3);
    expect(result.references).toEqual([
      '2022.CC50.3',
      '2026.CC1.1',
      '2026.EX1.2',
    ]);
    expect(result.results[1]).toMatchObject({
      agendaItemTitle: 'Bike lanes on Bloor Street',
      meetingDate: Date.UTC(2026, 0, 15),
      searchHeadline: null,
    });
  });

  it('sorts newest first when descending', async () => {
    await insertItems();

    expect((await search({ sortDirection: 'descending' })).references).toEqual([
      '2026.EX1.2',
      '2026.CC1.1',
      '2022.CC50.3',
    ]);
  });

  it('matches text and highlights it in the headline', async () => {
    await insertItems();

    const result = await search({ textQuery: 'housing' });

    expect(result.references).toEqual(['2026.EX1.2']);
    expect(result.results[0].searchHeadline).toContain('<mark>housing</mark>');
  });

  it('matches part of a reference', async () => {
    await insertItems();

    expect((await search({ textQuery: 'CC50' })).references).toEqual([
      '2022.CC50.3',
    ]);
  });

  it.each([
    [['bikes'], ['2026.CC1.1']],
    [['dogs'], ['2022.CC50.3']],
    [
      ['bikes', 'dogs'],
      ['2022.CC50.3', '2026.CC1.1'],
    ],
  ] as const)('filters by tags %j', async (tags, references) => {
    await insertItems();

    expect((await search({ tags: [...tags] })).references).toEqual(references);
  });

  it('requires both the tags and the text to match', async () => {
    await insertItems();

    const result = await search({ tags: ['bikes'], textQuery: 'housing' });

    expect(result).toMatchObject({ totalCount: 0, references: [] });
  });

  it.each([
    [[2560], ['2026.EX1.2']],
    [[2462], ['2022.CC50.3', '2026.CC1.1']],
    [
      [2462, 2560],
      ['2022.CC50.3', '2026.CC1.1', '2026.EX1.2'],
    ],
  ])('filters by decision bodies %j', async (decisionBodyIds, references) => {
    await insertItems();

    expect((await search({ decisionBodyIds })).references).toEqual(references);
  });

  it('filters by term', async () => {
    await insertItems();

    expect((await search({ termId: 7 })).references).toEqual(['2022.CC50.3']);
  });

  it.each([
    [
      { minimumDate: new Date(Date.UTC(2026, 0, 15)) },
      ['2026.CC1.1', '2026.EX1.2'],
    ],
    [
      { maximumDate: new Date(Date.UTC(2026, 0, 15)) },
      ['2022.CC50.3', '2026.CC1.1'],
    ],
    [
      {
        minimumDate: new Date(Date.UTC(2026, 0, 15)),
        maximumDate: new Date(Date.UTC(2026, 0, 15)),
      },
      ['2026.CC1.1'],
    ],
  ])('includes items on the boundary dates %j', async (dates, references) => {
    await insertItems();

    expect((await search(dates)).references).toEqual(references);
  });

  it('pages through results and keeps the total count on every page', async () => {
    await insertItems();

    const pages = await Promise.all(
      [0, 1, 5].map((page) => search({}, { page, pageSize: 2 })),
    );

    expect(pages.map((page) => page.references)).toEqual([
      ['2022.CC50.3', '2026.CC1.1'],
      ['2026.EX1.2'],
      [],
    ]);
    expect(pages.map((page) => page.totalCount)).toEqual([3, 3, 3]);
  });

  it('breaks ties on the same date by reference, so no item repeats across pages (#559, #588)', async () => {
    const sameDay = Date.UTC(2026, 2, 1);
    await insertAgendaItemRows(
      db,
      ['2026.PH1.3', '2026.PH1.1', '2026.PH1.2'].map((reference, i) =>
        agendaItem({ reference, agendaItemId: i, meetingDate: sameDay }),
      ),
    );

    for (const [sortDirection, expected] of [
      ['ascending', ['2026.PH1.1', '2026.PH1.2', '2026.PH1.3']],
      ['descending', ['2026.PH1.3', '2026.PH1.2', '2026.PH1.1']],
    ] as const) {
      const pages = await Promise.all(
        [0, 1, 2].map((page) =>
          search({ sortDirection }, { page, pageSize: 1 }),
        ),
      );
      expect(pages.flatMap((page) => page.references)).toEqual(expected);
    }
  });

  it('sorts by relevance, best match first', async () => {
    await insertAgendaItemRows(db, [
      agendaItem({
        reference: '2026.CC1.1',
        agendaItemTitle: 'Budget update',
        agendaItemSummary: '<p>Includes some housing money.</p>',
      }),
      agendaItem({
        reference: '2026.CC1.2',
        agendaItemId: 2,
        agendaItemTitle: 'Housing strategy',
        agendaItemSummary: '<p>Housing targets for housing providers.</p>',
      }),
    ]);

    const result = await search({
      textQuery: 'housing',
      sortBy: 'relevance',
      sortDirection: 'descending',
    });

    expect(result.references).toEqual(['2026.CC1.2', '2026.CC1.1']);
  });

  it('returns no results and a zero count when nothing matches', async () => {
    await insertItems();

    const result = await search({ textQuery: 'zzzznomatch' });

    expect(result).toMatchObject({ totalCount: 0, references: [] });
  });

  it('returns no results on an empty database', async () => {
    expect(await search()).toMatchObject({ totalCount: 0, references: [] });
  });

  it.each([
    ['a word made only of quotes (#611)', '"""', 3],
    ['a backslash (#586)', 'bike\\', 1],
  ])('does not fail on %s', async (_, textQuery, totalCount) => {
    await insertItems();

    expect((await search({ textQuery })).totalCount).toBe(totalCount);
  });
});

describe('getSubscribersToNotify', () => {
  const insertItems = () =>
    insertAgendaItemRows(db, [
      agendaItem({
        reference: '2026.CC1.1',
        agendaItemTitle: 'Bike lanes on Bloor Street',
      }),
      agendaItem({
        reference: '2026.EX1.2',
        agendaItemId: 2,
        decisionBodyId: 2560,
        agendaItemTitle: 'Affordable housing plan',
      }),
    ]);

  const matches = async () =>
    (await getSubscribersToNotify(db, await getPendingConsiderationIds(db)))
      .map(({ email, reference }) => `${email} ${reference}`)
      .sort();

  it('skips later imports even when they share an agenda item ID', async () => {
    await subscribeToSearch(db, {
      email: 'all@example.com',
      textQuery: '',
      tags: [],
      decisionBodyIds: [],
    });
    await insertAgendaItemRows(db, [agendaItem()]);
    const pendingIds = await getPendingConsiderationIds(db);
    await insertAgendaItemRows(db, [agendaItem({ meetingId: 2 })]);

    const matches = await getSubscribersToNotify(db, pendingIds);
    expect(matches.map((item) => item.meetingId)).toEqual([1]);
  });

  it('pairs each new item with every subscriber whose search matches it', async () => {
    await insertItems();
    await subscribeToSearch(db, {
      email: 'all@example.com',
      textQuery: '',
      tags: [],
      decisionBodyIds: [],
    });
    await subscribeToSearch(db, {
      email: 'bikes@example.com',
      textQuery: '',
      tags: ['bikes'],
      decisionBodyIds: [],
    });
    await subscribeToSearch(db, {
      email: 'executive@example.com',
      textQuery: '',
      tags: [],
      decisionBodyIds: [2560],
    });
    await subscribeToSearch(db, {
      email: 'housing@example.com',
      textQuery: 'housing',
      tags: [],
      decisionBodyIds: [2462],
    });

    expect(await matches()).toEqual([
      'all@example.com 2026.CC1.1',
      'all@example.com 2026.EX1.2',
      'bikes@example.com 2026.CC1.1',
      'executive@example.com 2026.EX1.2',
    ]);
  });

  it('returns the subscriber details and a numeric meeting date', async () => {
    await insertItems();
    const subscriber = await subscribeToSearch(db, {
      email: 'bikes@example.com',
      textQuery: 'bike',
      tags: [],
      decisionBodyIds: [],
    });

    const pendingIds = await getPendingConsiderationIds(db);
    expect(await getSubscribersToNotify(db, pendingIds)).toEqual([
      expect.objectContaining({
        reference: '2026.CC1.1',
        meetingDate: Date.UTC(2026, 0, 15, 15),
        email: 'bikes@example.com',
        unsubscribeToken: subscriber.unsubscribeToken,
        textQuery: 'bike',
        tags: [],
        decisionBodyIds: [],
      }),
    ]);
  });

  it('skips items that were already notified', async () => {
    await insertItems();
    await db
      .updateTable('RawAgendaItemConsiderations')
      .set('notificationSent', true)
      .where('reference', '=', '2026.CC1.1')
      .execute();
    await subscribeToSearch(db, {
      email: 'all@example.com',
      textQuery: '',
      tags: [],
      decisionBodyIds: [],
    });

    expect(await matches()).toEqual(['all@example.com 2026.EX1.2']);
  });

  it('lists an item once for a subscriber with several matching searches', async () => {
    await insertItems();
    for (const textQuery of ['', 'bike', 'bloor']) {
      await subscribeToSearch(db, {
        email: 'all@example.com',
        textQuery,
        tags: [],
        decisionBodyIds: [],
      });
    }

    expect(await matches()).toEqual([
      'all@example.com 2026.CC1.1',
      'all@example.com 2026.EX1.2',
    ]);
  });

  it('skips subscribers with an empty email', async () => {
    await insertItems();
    const { id } = await db
      .insertInto('Subscribers')
      .values({ email: '' })
      .returning('id')
      .executeTakeFirstOrThrow();
    await db.insertInto('Subscriptions').values({ subscriberId: id }).execute();

    expect(await matches()).toEqual([]);
  });

  it('returns nothing when there are no new items', async () => {
    await subscribeToSearch(db, {
      email: 'all@example.com',
      textQuery: '',
      tags: [],
      decisionBodyIds: [],
    });

    expect(await matches()).toEqual([]);
  });
});
