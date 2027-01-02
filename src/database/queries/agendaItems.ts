import {
  Address,
  TMMISAgendaItem,
  AgendaItemSubjectTerm,
} from '@/api/agendaItem';
import { DB, JsonArray, JsonValue } from '@/database/allDbTypes';
import { agendaItemConflictColumns } from '@/database/columns';
import { queryAndTagsToPostgresTextSearchQuery } from '@/logic/parseQuery';
import { SearchOptions, SearchPagination } from '@/logic/search';
import { Kysely, sql } from 'kysely';
import { processSubjectTerms } from '@/database/pipelines/textParseUtils';
import { toSlug } from '@/logic/toSlug';

export interface AgendaItem {
  id: string;
  termId: number;
  agendaItemId: number;
  councilAgendaItemId: number;
  decisionBodyId: number;
  meetingId: number;
  itemProcessId: number;
  decisionBodyName: string;
  meetingDate: number;
  reference: string;
  termYear: string;
  agendaCd: string;
  meetingNumber: string;
  itemStatus: string;
  agendaItemTitle: string;
  agendaItemSummary: string;
  agendaItemRecommendation: string | null;
  decisionRecommendations: string | null;
  decisionAdvice: string | null;
  subjectTerms: string;
  wardId: number[] | null;
  backgroundAttachmentId: number[] | null;
  agendaItemAddress: Address[] | null;
  address: string[] | null;
  geoLocation: string[] | null;
  planningApplicationNumber: string | null;
  neighbourhoodId: number[] | null;
}

export type AgendaItemSearchResult = AgendaItem & {
  searchHeadline: string | null;
};

type AgendaItemForSubjectTerm = Pick<
  AgendaItem,
  'agendaItemId' | 'subjectTerms'
>;

const cleanAgendaItem = <
  T extends { meetingDate: string; agendaItemAddress: JsonValue },
>({
  meetingDate,
  agendaItemAddress,
  ...rest
}: T) => {
  return {
    meetingDate: parseInt(meetingDate),
    agendaItemAddress: agendaItemAddress as Address[] | null,
    ...rest,
  };
};

export const insertAgendaItems = async (
  db: Kysely<DB>,
  items: TMMISAgendaItem[],
) => {
  const asDBType = items.map(({ id: _, agendaItemAddress, ...item }) => ({
    ...item,
    agendaItemAddress: agendaItemAddress as unknown as JsonArray,
  }));

  // kinda convoluted upsert but it gets the job done 🤷:

  // for ez idempotent updates, it makes sense to just re-insert
  // all the data from the previous to next month (rather than trying
  // to compare whether the data needs updating, or risk inserting duplicate rows).

  // since agenda item considerations can change over time
  // (most notably, before/after the council actually votes on it)
  // we need to run an ON CONFLICT clause in the INSERT query,
  // which requires a UNIQUE constraint on the columns specified in the ON CONFLICT clause

  // that UNIQUE constraint (mostly) holds over the source data set, but there were a
  // couple instances of it not being true. in those instances, the only way to differentiate
  // the two agenda items is using `agendaItemId`, because they have the same reference,
  // same meeting ID, same meeting time, etc.

  // the newer one (by inspection of relevant columns that might not be possible to automate) had a higher agendaItemId.
  // if agendaItemId is tied we take the fresh values

  // all of this is just best effort to get the thing off the ground and we can refine later

  return await db
    .insertInto('RawAgendaItemConsiderations')
    .onConflict((onConflict) =>
      onConflict.columns(['reference', 'meetingId']).doUpdateSet((eb) =>
        Object.fromEntries(
          agendaItemConflictColumns
            .filter((column) => column !== 'id')
            .map((column) => [
              column,
              eb
                .case()
                .when(
                  'RawAgendaItemConsiderations.agendaItemId',
                  '<=',
                  eb.ref('excluded.agendaItemId'),
                )
                .then(eb.ref(`excluded.${column}`))
                .else(eb.ref(`RawAgendaItemConsiderations.${column}`))
                .end(),
            ]),
        ),
      ),
    )
    .values(asDBType)
    .execute();
};

const CATEGORY_WRITE_LOCK_KEY = 7042698;
const MAX_IDS_PER_QUERY = 8_000;

export const inTransaction = <T>(
  db: Kysely<DB>,
  fn: (trx: Kysely<DB>) => Promise<T>,
): Promise<T> => (db.isTransaction ? fn(db) : db.transaction().execute(fn));

// Serializes full category rebuilds against hourly agenda item updates
// without blocking concurrent SELECT readers (unlike TRUNCATE).
export const acquireCategoryWriteLock = async (
  trx: Kysely<DB>,
): Promise<void> => {
  await sql`SELECT pg_advisory_xact_lock(${CATEGORY_WRITE_LOCK_KEY})`.execute(
    trx,
  );
};

export const insertAgendaItemSubjectTerms = async (
  db: Kysely<DB>,
  items: AgendaItemSubjectTerm[],
): Promise<number> => {
  const uniqueRows = [
    ...new Map(
      items.map((row) => [`${row.agendaItemId}::${row.subjectTermSlug}`, row]),
    ).values(),
  ];
  // Inserts are batched due to postgres limit of 65,535 bind parameters per
  // statement. A complete backfill of the data would exceed this (100k+).
  const maxRowsPerInsert = 8_000;
  return inTransaction(db, async (trx) => {
    let insertedRowCount = 0;
    for (let i = 0; i < uniqueRows.length; i += maxRowsPerInsert) {
      const rows = await trx
        .insertInto('AgendaItemSubjectTerms')
        .values(
          uniqueRows
            .slice(i, i + maxRowsPerInsert)
            .map(
              ({
                agendaItemId,
                subjectTermRaw,
                subjectTermNormalized,
                subjectTermSlug,
              }) => ({
                agendaItemId,
                subjectTermRaw,
                subjectTermNormalized,
                subjectTermSlug,
              }),
            ),
        )
        .onConflict((oc) =>
          oc.columns(['agendaItemId', 'subjectTermSlug']).doUpdateSet((eb) => ({
            subjectTermRaw: eb.ref('excluded.subjectTermRaw'),
            subjectTermNormalized: eb.ref('excluded.subjectTermNormalized'),
          })),
        )
        .returningAll()
        .execute();
      insertedRowCount += rows.length;
    }
    return insertedRowCount;
  });
};

export const updateAgendaItemCategories = async (
  db: Kysely<DB>,
  agendaItemIds?: number[],
): Promise<number> => {
  if (agendaItemIds && agendaItemIds.length === 0) {
    return 0;
  }

  return inTransaction(db, async (trx) => {
    await trx
      .deleteFrom('AgendaItemCategories as aic')
      .$if(Boolean(agendaItemIds), (qb) =>
        qb.where('aic.agendaItemId', 'in', agendaItemIds!),
      )
      .where((eb) =>
        eb.not(
          eb.exists(
            eb
              .selectFrom('AgendaItemSubjectTerms as atst')
              .innerJoin(
                'TagCategories as tc',
                'atst.subjectTermSlug',
                'tc.tagSlug',
              )
              .select(eb.val(1).as('one'))
              .whereRef('atst.agendaItemId', '=', 'aic.agendaItemId')
              .whereRef('tc.category', '=', 'aic.category')
              .where('tc.category', '!=', 'Uncategorized'),
          ),
        ),
      )
      .execute();

    const result = await trx
      .insertInto('AgendaItemCategories')
      .expression((eb) => {
        let query = eb
          .selectFrom('AgendaItemSubjectTerms as atst')
          .innerJoin(
            'TagCategories as tc',
            'atst.subjectTermSlug',
            'tc.tagSlug',
          )
          // Unclassifiable terms keep a TagCategories row so they aren't
          // classified again, but it isn't a category to show on an item.
          .where('tc.category', '!=', 'Uncategorized')
          .select(['atst.agendaItemId', 'tc.category'])
          .distinct();

        if (agendaItemIds) {
          query = query.where('atst.agendaItemId', 'in', agendaItemIds);
        }

        return query;
      })
      .onConflict((oc) => oc.columns(['agendaItemId', 'category']).doNothing())
      .executeTakeFirst();

    return Number(result?.numInsertedOrUpdatedRows ?? 0);
  });
};

export const syncAgendaItemSubjectTermsAndCategories = async (
  db: Kysely<DB>,
  agendaItems: TMMISAgendaItem[] | AgendaItemForSubjectTerm[],
): Promise<{ subjectTermsCount: number; categoriesCount: number }> => {
  if (agendaItems.length === 0) {
    return { subjectTermsCount: 0, categoriesCount: 0 };
  }

  const uniqueAgendaItemIds = [
    ...new Set(agendaItems.map((item) => item.agendaItemId)),
  ];
  const normalizedSubjectTerms = normalizeSubjectTerms(agendaItems);

  return inTransaction(db, async (trx) => {
    await acquireCategoryWriteLock(trx);

    let categoriesCount = 0;
    for (let i = 0; i < uniqueAgendaItemIds.length; i += MAX_IDS_PER_QUERY) {
      const idChunk = uniqueAgendaItemIds.slice(i, i + MAX_IDS_PER_QUERY);
      await trx
        .deleteFrom('AgendaItemSubjectTerms')
        .where('agendaItemId', 'in', idChunk)
        .execute();
    }

    const subjectTermsCount =
      normalizedSubjectTerms.length > 0
        ? await insertAgendaItemSubjectTerms(trx, normalizedSubjectTerms)
        : 0;

    for (let i = 0; i < uniqueAgendaItemIds.length; i += MAX_IDS_PER_QUERY) {
      const idChunk = uniqueAgendaItemIds.slice(i, i + MAX_IDS_PER_QUERY);
      categoriesCount += await updateAgendaItemCategories(trx, idChunk);
    }

    return { subjectTermsCount, categoriesCount };
  });
};

export function normalizeSubjectTerms(
  agendaItems: TMMISAgendaItem[] | AgendaItemForSubjectTerm[],
): AgendaItemSubjectTerm[] {
  return agendaItems.flatMap((item) => {
    if (!item.subjectTerms) {
      console.log(
        `Skipping agendaItemId ${item.agendaItemId} — empty or missing subjectTerms`,
      );
      return [];
    }
    return processSubjectTerms(item.subjectTerms).map((term) => ({
      agendaItemId: item.agendaItemId,
      subjectTermRaw: term.raw,
      subjectTermNormalized: term.normalized,
      subjectTermSlug: toSlug(term.normalized),
    }));
  });
}

export const processAgendaItemSubjectTerms = async (db: Kysely<DB>) => {
  await inTransaction(db, async (trx) => {
    await acquireCategoryWriteLock(trx);
    // Use DELETE instead of TRUNCATE so concurrent readers see the previous
    // committed rows via MVCC instead of blocking on ACCESS EXCLUSIVE.
    await trx.deleteFrom('AgendaItemCategories').execute();
    await trx.deleteFrom('AgendaItemSubjectTerms').execute();
    console.log('Cleared AgendaItemCategories and AgendaItemSubjectTerms.');

    // Fetch agenda items and process by batchSize sequentially
    let offset = 0;
    // Setting medium batch size
    const batchSize = 2_500;
    let hasMore = true;
    while (hasMore) {
      const agendaItemRecords = await trx
        .selectFrom('RawAgendaItemConsiderations')
        .select(['reference', 'meetingId', 'agendaItemId', 'subjectTerms'])
        .limit(batchSize)
        .offset(offset)
        .orderBy('agendaItemId')
        .execute();

      hasMore = agendaItemRecords.length > 0;
      if (!hasMore) break;

      const normalizedSubjectTerms = normalizeSubjectTerms(agendaItemRecords);

      if (normalizedSubjectTerms.length > 0) {
        const rowsInserted = await insertAgendaItemSubjectTerms(
          trx,
          normalizedSubjectTerms,
        );
        const categoriesCount = await updateAgendaItemCategories(
          trx,
          agendaItemRecords.map((r) => r.agendaItemId),
        );
        console.log(
          `Processed and inserted ${rowsInserted} subject terms and mapped ${categoriesCount} categories for agenda items.`,
        );
      } else {
        console.log('No subject terms to process for agenda items.');
      }
      offset += batchSize;
    }
  });
};

export const getAgendaItemByReference = async (
  db: Kysely<DB>,
  reference: string,
) => {
  const agendaItem = await db
    .selectFrom('RawAgendaItemConsiderations')
    .selectAll()
    .where('reference', '=', reference)
    .orderBy('meetingDate', 'desc')
    .executeTakeFirst();

  return agendaItem ? cleanAgendaItem(agendaItem) : undefined;
};

export type VoteWithContact = {
  contactName: string;
  contactSlug: string | null;
  photoUrl: string | null;
  value: string;
};

export type MotionWithVotes = {
  motionId: string;
  motionType: string;
  voteDescription: string;
  dateTime: string;
  result: string;
  resultKind: string;
  yesVotes: number;
  noVotes: number;
  committeeName: string;
  votes: VoteWithContact[];
};

export const getMotionsWithVotesByReference = async (
  db: Kysely<DB>,
  reference: string,
): Promise<MotionWithVotes[]> => {
  const motions = await db
    .selectFrom('Motions')
    .innerJoin(
      'Committees',
      'Committees.committeeSlug',
      'Motions.committeeSlug',
    )
    .select([
      'Motions.motionId',
      'Motions.motionType',
      'Motions.voteDescription',
      'Motions.dateTime',
      'Motions.result',
      'Motions.resultKind',
      'Motions.yesVotes',
      'Motions.noVotes',
      'Committees.committeeName',
    ])
    .where('Motions.agendaItemNumber', '=', reference)
    .orderBy('Motions.dateTime', 'desc')
    .execute();

  if (motions.length === 0) {
    return [];
  }

  const allVotes = await db
    .selectFrom('Votes')
    .leftJoin('Contacts', 'Contacts.contactSlug', 'Votes.contactSlug')
    .select((eb) => [
      'Votes.motionId',
      eb.fn
        .coalesce(
          'Contacts.contactName',
          eb
            .selectFrom('RawVotes')
            .select('contactName')
            .whereRef('agendaItemNumber', '=', 'Votes.agendaItemNumber')
            .whereRef('motionId', '=', 'Votes.motionId')
            .whereRef('contactSlug', '=', 'Votes.contactSlug')
            .limit(1),
          'Votes.contactSlug',
        )
        .as('contactName'),
      'Contacts.contactSlug',
      'Contacts.photoUrl',
      'Votes.value',
    ])
    .where('Votes.agendaItemNumber', '=', reference)
    .orderBy('contactName', 'asc')
    .execute();

  return motions.map((motion) => ({
    ...motion,
    votes: allVotes.filter((vote) => vote.motionId === motion.motionId),
  }));
};

type SearchAgendaItemArgs = {
  options: SearchOptions;
  pagination: SearchPagination;
};
export const searchAgendaItems = async (
  db: Kysely<DB>,
  {
    options: {
      textQuery,
      tags,
      decisionBodyIds,
      termId,
      sortBy,
      sortDirection,
      minimumDate,
      maximumDate,
    },
    pagination: { page, pageSize },
  }: SearchAgendaItemArgs,
) => {
  // Generate separate queries for tags and text to filter independently
  const tagsQuery = queryAndTagsToPostgresTextSearchQuery({
    textQuery: '',
    tags,
  });
  const textOnlyQuery = queryAndTagsToPostgresTextSearchQuery({
    textQuery,
    tags: [],
  });
  const combinedQuery = queryAndTagsToPostgresTextSearchQuery({
    textQuery,
    tags,
  });

  const commonTables = db
    .with('mostRecentConsiderations', (db) =>
      db
        .selectFrom('RawAgendaItemConsiderations')
        .selectAll()
        .distinctOn('reference')
        .orderBy('reference', 'asc')
        .orderBy('meetingDate', 'desc'),
    )
    .with('query', (db) =>
      db.selectNoFrom(sql`to_tsquery('english', ${combinedQuery})`.as('query')),
    )
    .with('filteredAgendaItems', (db) => {
      let query = db
        .selectFrom(['mostRecentConsiderations', 'query'])
        .select(agendaItemConflictColumns)
        .$if(Boolean(combinedQuery), (query) =>
          query.select(sql`ts_rank("textSearchVector", query)`.as('rank')),
        );

      if (decisionBodyIds.length > 0) {
        query = query.where((eb) =>
          eb('decisionBodyId', '=', sql<number>`ANY(${decisionBodyIds})`),
        );
      }

      if (termId !== undefined) {
        query = query.where('termId', '=', termId);
      }

      // Apply tag filtering as a mandatory condition
      if (tagsQuery) {
        query = query.where(
          sql<boolean>`"textSearchVector" @@ to_tsquery('english', ${tagsQuery})`,
        );
      }

      // Apply text filtering (can match in search vector or reference field)
      if (textOnlyQuery) {
        query = query.where((eb) =>
          eb.or([
            sql<boolean>`"textSearchVector" @@ to_tsquery('english', ${textOnlyQuery})`,
            // Partial matching of text query to 'reference' column of action item
            eb('reference', 'ilike', `%${textQuery}%`),
          ]),
        );
      }

      if (minimumDate !== undefined) {
        query = query.where(
          'meetingDate',
          '>=',
          minimumDate.getTime().toString(),
        );
      }

      if (maximumDate !== undefined) {
        query = query.where(
          'meetingDate',
          '<=',
          maximumDate.getTime().toString(),
        );
      }

      return query;
    });

  const totalCount = (
    await commonTables
      .selectFrom('filteredAgendaItems')
      .select(sql<number>`COUNT(*)`.as('count'))
      .executeTakeFirstOrThrow()
  ).count;

  const headlineExpr = textOnlyQuery
    ? sql<
        string | null
      >`ts_headline('english', regexp_replace("agendaItemSummary", '<[^>]+>', ' ', 'g'), to_tsquery('english', ${textOnlyQuery}), 'StartSel=<mark>, StopSel=</mark>, HighlightAll=true')`
    : sql<string | null>`NULL`;

  let query = commonTables
    .selectFrom('filteredAgendaItems')
    .select(agendaItemConflictColumns)
    .select(headlineExpr.as('searchHeadline'));

  query = query
    .orderBy(
      sortBy === 'relevance' && Boolean(combinedQuery) ? 'rank' : 'meetingDate',
      sortDirection === 'ascending' ? 'asc' : 'desc',
    )
    .orderBy('reference', sortDirection === 'ascending' ? 'asc' : 'desc')
    .limit(pageSize)
    .offset(page * pageSize);

  const rawResults = await query.execute();

  const results = rawResults.map(
    cleanAgendaItem,
  ) as unknown as AgendaItemSearchResult[];

  return {
    totalCount,
    page,
    pageSize,
    results,
  };
};

export const getPendingConsiderationIds = async (db: Kysely<DB>) => {
  const rows = await db
    .selectFrom('RawAgendaItemConsiderations')
    .select('id')
    .where('notificationSent', '=', false)
    .execute();
  return rows.map(({ id }) => id);
};

export const getSubscribersToNotify = async (
  db: Kysely<DB>,
  considerationIds: string[],
) => {
  const rawResults = await db
    .with('newConsiderations', (db) =>
      db
        .selectFrom('RawAgendaItemConsiderations')
        .selectAll()
        .where('id', '=', sql<string>`ANY(${considerationIds}::UUID[])`)
        .where('notificationSent', '=', false),
    )
    .selectFrom('newConsiderations')
    .innerJoinLateral(
      (db) =>
        db
          .selectFrom('Subscriptions')
          .innerJoin(
            'Subscribers',
            'Subscribers.id',
            'Subscriptions.subscriberId',
          )
          .selectAll('Subscriptions')
          .select(['Subscribers.email', 'Subscribers.unsubscribeToken'])
          .select(
            sql`ts_rank("newConsiderations"."textSearchVector", "Subscriptions"."tsQuery")`.as(
              'rank',
            ),
          )
          .distinctOn('subscriberId')
          .where((eb) =>
            eb.or([
              eb(
                sql<
                  number | null
                >`array_length("Subscriptions"."decisionBodyIds", 1)`,
                'is',
                null,
              ),
              eb(
                'newConsiderations.decisionBodyId',
                '=',
                sql<number>`ANY("Subscriptions"."decisionBodyIds")`,
              ),
            ]),
          )
          .where((eb) =>
            eb.or([
              eb('Subscriptions.tsQuery', 'is', null),
              eb(
                'newConsiderations.textSearchVector',
                '@@',
                eb.ref('Subscriptions.tsQuery'),
              ),
            ]),
          )
          .where('Subscribers.email', '!=', '')
          .as('matchingSubscriptions'),
      (join) => join.onTrue(),
    )
    .selectAll(['newConsiderations'])
    .select([
      'matchingSubscriptions.email',
      'matchingSubscriptions.unsubscribeToken',
      'matchingSubscriptions.decisionBodyIds',
      'matchingSubscriptions.tags',
      'matchingSubscriptions.textQuery',
    ])
    .orderBy('matchingSubscriptions.subscriberId')
    .orderBy('matchingSubscriptions.rank', 'desc')
    .orderBy('newConsiderations.id')
    .execute();

  return rawResults.map(cleanAgendaItem);
};

export const setAgendaItemsToNotified = async (
  db: Kysely<DB>,
  considerationIds: string[],
) => {
  await db
    .updateTable('RawAgendaItemConsiderations')
    .where('id', '=', sql<string>`ANY(${considerationIds}::UUID[])`)
    .where('notificationSent', '=', false)
    .set('notificationSent', true)
    .execute();
};
