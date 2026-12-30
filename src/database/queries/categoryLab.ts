import { Kysely, sql } from 'kysely';
import { allTags, TagEnum } from '@/constants/tags';
import { DB } from '@/database/allDbTypes';
import { CategoryLabFilters, NO_CATEGORY } from '@/logic/categoryLab';
import { queryAndTagsToPostgresTextSearchQuery } from '@/logic/parseQuery';

// Queries for the Labs page that compares tags with categories (/labs/categories).

const UNCATEGORIZED = 'Uncategorized';

export type LabSubjectTerm = {
  slug: string;
  name: string;
  /** Includes `Uncategorized`. Empty when the term hasn't been classified. */
  categories: string[];
};

export type LabItem = {
  reference: string;
  title: string;
  decisionBodyName: string;
  meetingDate: number;
  tags: TagEnum[];
  categories: string[];
  subjectTerms: LabSubjectTerm[];
};

const tagKeys = Object.keys(allTags) as TagEnum[];

const tagsToTsQuery = (tags: TagEnum[]) =>
  sql`to_tsquery('english', ${queryAndTagsToPostgresTextSearchQuery({ textQuery: '', tags })})`;

const tagQueryRows = sql<{ tag: TagEnum; query: unknown }>`
  (
    VALUES
      ${sql.join(tagKeys.map((tag) => sql`(${tag}, ${tagsToTsQuery([tag])})`))}
  )
`;

/**
 * An item has a row for each meeting that considered it. Like the site search,
 * this keeps the latest one.
 */
const latestConsiderations = (db: Kysely<DB>) =>
  db.selectFrom('RawAgendaItemConsiderations as item').where((eb) =>
    eb.not(
      eb.exists(
        eb
          .selectFrom('RawAgendaItemConsiderations as newer')
          .whereRef('newer.reference', '=', 'item.reference')
          .where(
            sql<boolean>`(newer."meetingDate", newer.id) > (item."meetingDate", item.id)`,
          ),
      ),
    ),
  );

const escapeLike = (text: string) => text.replaceAll(/[\\%_]/g, '\\$&');

const startOfTorontoDay = (date: string, addDays = 0) =>
  sql<string>`
  (
    EXTRACT(
      EPOCH
      FROM
        (
          ${date}::date + ${addDays}::INT
        )::TIMESTAMP AT TIME ZONE 'America/Toronto'
    ) * 1000
  )::BIGINT
`;

const filteredItems = (db: Kysely<DB>, filters: CategoryLabFilters) => {
  let query = latestConsiderations(db);

  const textQuery = queryAndTagsToPostgresTextSearchQuery({
    textQuery: filters.text,
    tags: [],
  });
  if (textQuery) {
    query = query.where((eb) =>
      eb.or([
        sql<boolean>`item."textSearchVector" @@ to_tsquery('english', ${textQuery})`,
        eb('item.reference', 'ilike', `%${escapeLike(filters.text)}%`),
      ]),
    );
  }

  if (filters.tags.length > 0) {
    query = query.where(
      sql<boolean>`item."textSearchVector" @@ ${tagsToTsQuery(filters.tags)}`,
    );
  }
  if (filters.excludedTags.length > 0) {
    query = query.where(
      sql<boolean>`NOT item."textSearchVector" @@ ${tagsToTsQuery(filters.excludedTags)}`,
    );
  }

  const inCategories = (categories: string[]) => {
    const names = categories.filter((category) => category !== NO_CATEGORY);
    const matches = [];
    if (names.length > 0) {
      matches.push(sql<boolean>`
  EXISTS (
    SELECT
    FROM
      "AgendaItemCategories" AS c
    WHERE
      c."agendaItemId" = item."agendaItemId"
      AND c.category = ANY (${names})
  )
`);
    }
    if (categories.includes(NO_CATEGORY)) {
      matches.push(sql<boolean>`
  NOT EXISTS (
    SELECT
    FROM
      "AgendaItemCategories" AS c
    WHERE
      c."agendaItemId" = item."agendaItemId"
  )
`);
    }
    return matches;
  };
  if (filters.categories.length > 0) {
    query = query.where((eb) => eb.or(inCategories(filters.categories)));
  }
  for (const match of inCategories(filters.excludedCategories)) {
    query = query.where((eb) => eb.not(match));
  }

  if (filters.term) {
    query = query.where('item.agendaItemId', 'in', (eb) =>
      eb
        .selectFrom('AgendaItemSubjectTerms')
        .select('agendaItemId')
        .where('subjectTermSlug', '=', filters.term!),
    );
  }
  if (filters.termSearch) {
    const pattern = `%${escapeLike(filters.termSearch)}%`;
    query = query.where('item.agendaItemId', 'in', (eb) =>
      eb
        .selectFrom('AgendaItemSubjectTerms')
        .select('agendaItemId')
        .where((eb) =>
          eb.or([
            eb('subjectTermRaw', 'ilike', pattern),
            eb('subjectTermNormalized', 'ilike', pattern),
          ]),
        ),
    );
  }

  if (filters.decisionBodies.length > 0) {
    query = query.where('item.decisionBodyName', 'in', filters.decisionBodies);
  }
  if (filters.from) {
    query = query.where(
      'item.meetingDate',
      '>=',
      startOfTorontoDay(filters.from),
    );
  }
  if (filters.to) {
    query = query.where(
      'item.meetingDate',
      '<',
      startOfTorontoDay(filters.to, 1),
    );
  }

  return query;
};

/** Newest first. `page` starts at 1. */
export const getLabItems = async (
  db: Kysely<DB>,
  filters: CategoryLabFilters,
  { page, pageSize }: { page: number; pageSize: number },
): Promise<{ totalCount: number; items: LabItem[] }> => {
  // The count is joined to the page of ids so the filters only run once.
  const idRows = await db
    .with('filtered', () =>
      filteredItems(db, filters).select([
        'item.id',
        'item.meetingDate',
        'item.reference',
      ]),
    )
    .selectFrom((eb) =>
      eb
        .selectFrom('filtered')
        .select((eb) => eb.fn.countAll<string>().as('count'))
        .as('total'),
    )
    .leftJoin(
      (eb) =>
        eb
          .selectFrom('filtered')
          .select('id')
          .orderBy('meetingDate', 'desc')
          .orderBy('reference', 'desc')
          .limit(pageSize)
          .offset((page - 1) * pageSize)
          .as('page'),
      (join) => join.onTrue(),
    )
    .select(['total.count', 'page.id'])
    .execute();

  const totalCount = Number(idRows[0]?.count ?? 0);
  const ids = idRows.flatMap(({ id }) => id ?? []);
  if (ids.length === 0) return { totalCount, items: [] };

  const [rows, tagRows, categoryRows, termRows] = await Promise.all([
    db
      .selectFrom('RawAgendaItemConsiderations')
      .select([
        'agendaItemId',
        'reference',
        'agendaItemTitle',
        'decisionBodyName',
        'meetingDate',
      ])
      .where('id', 'in', ids)
      .orderBy('meetingDate', 'desc')
      .orderBy('reference', 'desc')
      .execute(),
    db
      .selectFrom('RawAgendaItemConsiderations as item')
      .innerJoin(tagQueryRows.as<'t'>(sql`t (tag, query)`), (join) =>
        join.on(sql<boolean>`item."textSearchVector" @@ t.query`),
      )
      .select(['item.agendaItemId', 't.tag'])
      .where('item.id', 'in', ids)
      .execute(),
    db
      .selectFrom('AgendaItemCategories as c')
      .innerJoin(
        'RawAgendaItemConsiderations as item',
        'item.agendaItemId',
        'c.agendaItemId',
      )
      .select(['c.agendaItemId', 'c.category'])
      .where('item.id', 'in', ids)
      .orderBy('c.category')
      .execute(),
    db
      .selectFrom('AgendaItemSubjectTerms as s')
      .innerJoin(
        'RawAgendaItemConsiderations as item',
        'item.agendaItemId',
        's.agendaItemId',
      )
      .leftJoin('TagCategories as tc', 'tc.tagSlug', 's.subjectTermSlug')
      .select((eb) => [
        's.agendaItemId',
        's.subjectTermSlug as slug',
        's.subjectTermRaw as name',
        sql<
          string[]
        >`ARRAY_REMOVE(ARRAY_AGG(${eb.ref('tc.category')} ORDER BY ${eb.ref('tc.category')}), NULL)`.as(
          'categories',
        ),
      ])
      .where('item.id', 'in', ids)
      .groupBy(['s.agendaItemId', 's.subjectTermSlug', 's.subjectTermRaw'])
      .orderBy('s.subjectTermRaw')
      .execute(),
  ]);

  return {
    totalCount,
    items: rows.map((row) => {
      const ofItem = ({ agendaItemId }: { agendaItemId: number }) =>
        agendaItemId === row.agendaItemId;
      const itemTags = tagRows.filter(ofItem).map(({ tag }) => tag);
      return {
        reference: row.reference,
        title: row.agendaItemTitle,
        decisionBodyName: row.decisionBodyName,
        meetingDate: Number(row.meetingDate),
        tags: tagKeys.filter((tag) => itemTags.includes(tag)),
        categories: categoryRows.filter(ofItem).map((c) => c.category),
        subjectTerms: termRows
          .filter(ofItem)
          .map(({ slug, name, categories }) => ({ slug, name, categories })),
      };
    }),
  };
};

export const getLabFilterOptions = async (db: Kysely<DB>) => {
  const [categories, decisionBodies] = await Promise.all([
    db
      .selectFrom('TagCategories')
      .select('category')
      .distinct()
      .where('category', '!=', UNCATEGORIZED)
      .orderBy('category')
      .execute(),
    db
      .selectFrom('RawAgendaItemConsiderations')
      .select('decisionBodyName')
      .distinct()
      .orderBy('decisionBodyName')
      .execute(),
  ]);
  return {
    categories: categories.map((row) => row.category),
    decisionBodies: decisionBodies.map((row) => row.decisionBodyName),
  };
};

export type LabCounts = {
  itemCount: number;
  /** Items per category name or NO_CATEGORY, including categories without items. */
  byCategory: Record<string, number>;
  /** Items per tag, including tags without items. */
  byTag: Record<string, number>;
  /** Items per tag, then per category name or NO_CATEGORY. Omits zeros. */
  byTagAndCategory: Record<string, Record<string, number>>;
};

/**
 * Counts every item, so callers must cache the result. An item with several
 * tags or categories is counted under each of them.
 */
export const getLabCounts = async (db: Kysely<DB>): Promise<LabCounts> => {
  const { rows } = await sql<{
    tag: TagEnum | null;
    category: string | null;
    count: number;
  }>`
    WITH
      latest AS MATERIALIZED (${latestConsiderations(db).select(['item.id', 'item.agendaItemId'])}),
      "itemTags" AS MATERIALIZED (
        SELECT
          t.tag,
          latest."agendaItemId"
        FROM
          ${tagQueryRows} AS t (tag, query)
          JOIN "RawAgendaItemConsiderations" AS item ON item."textSearchVector" @@ t.query
          JOIN latest ON latest.id = item.id
      ),
      "itemCategories" AS MATERIALIZED (
        SELECT
          latest."agendaItemId",
          COALESCE(c.category, ${NO_CATEGORY}) AS category
        FROM
          latest
          LEFT JOIN "AgendaItemCategories" AS c ON c."agendaItemId" = latest."agendaItemId"
      )
    SELECT
      NULL AS tag,
      NULL AS category,
      COUNT(*)::INT AS count
    FROM
      latest
    UNION ALL
    SELECT
      NULL,
      category,
      COUNT(*)::INT
    FROM
      "itemCategories"
    GROUP BY
      category
    UNION ALL
    SELECT DISTINCT
      NULL,
      category,
      0
    FROM
      "TagCategories"
    WHERE
      category <> ${UNCATEGORIZED}
    UNION ALL
    SELECT
      tag,
      NULL,
      COUNT(*)::INT
    FROM
      "itemTags"
    GROUP BY
      tag
    UNION ALL
    SELECT
      tag,
      category,
      COUNT(*)::INT
    FROM
      "itemTags"
      JOIN "itemCategories" USING ("agendaItemId")
    GROUP BY
      tag,
      category
  `.execute(db);

  const counts: LabCounts = {
    itemCount: 0,
    byCategory: { [NO_CATEGORY]: 0 },
    byTag: Object.fromEntries(tagKeys.map((tag) => [tag, 0])),
    byTagAndCategory: {},
  };
  for (const { tag, category, count } of rows) {
    if (tag !== null && category !== null) {
      (counts.byTagAndCategory[tag] ??= {})[category] = count;
    } else if (tag !== null) {
      counts.byTag[tag] = count;
    } else if (category !== null) {
      // Categories without items only have the row with a count of 0.
      counts.byCategory[category] = Math.max(
        counts.byCategory[category] ?? 0,
        count,
      );
    } else {
      counts.itemCount = count;
    }
  }
  return counts;
};

export type LabTermCount = { slug: string; name: string; itemCount: number };

/**
 * Subject terms given a category, by the number of items that carry them. For
 * NO_CATEGORY, the terms on items without a category, counting only those items.
 */
export const getLabCategoryTerms = async (
  db: Kysely<DB>,
  category: string,
): Promise<LabTermCount[]> => {
  const query = latestConsiderations(db)
    .innerJoin(
      'AgendaItemSubjectTerms as s',
      's.agendaItemId',
      'item.agendaItemId',
    )
    .select((eb) => [
      's.subjectTermSlug as slug',
      eb.fn.min('s.subjectTermRaw').as('name'),
      sql<number>`COUNT(*)::INT`.as('itemCount'),
    ])
    .groupBy('s.subjectTermSlug')
    .orderBy('itemCount', 'desc')
    .orderBy('slug');

  return category === NO_CATEGORY
    ? query
        .where(({ not, exists, selectFrom }) =>
          not(
            exists(
              selectFrom('AgendaItemCategories as c').whereRef(
                'c.agendaItemId',
                '=',
                'item.agendaItemId',
              ),
            ),
          ),
        )
        .execute()
    : query
        .where('s.subjectTermSlug', 'in', (eb) =>
          eb
            .selectFrom('TagCategories')
            .select('tagSlug')
            .where('category', '=', category),
        )
        .execute();
};
