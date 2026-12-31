import { createDB } from '@/database/kyselyDb';
import { ExpressionBuilder, Kysely, sql } from 'kysely';
import { DB } from '@/database/allDbTypes';
import { AgendaItem } from '@/app/councillors/[contactSlug]/types/index';
import { getVoteTermDates, VoteTerm } from '@/logic/voteTerm';

// Keeps only motions voted on during the given term.
function motionInTerm(eb: ExpressionBuilder<DB, 'Motions'>, term: VoteTerm) {
  const { start, end } = getVoteTermDates(term);
  const motionDate = sql<string>`LEFT("Motions"."dateTime", 10)`;
  return eb.and([
    ...(start ? [eb(motionDate, '>=', start)] : []),
    ...(end ? [eb(motionDate, '<', end)] : []),
  ]);
}

// return agenda items, and the count
export async function getCouncillorItemsPaginated(
  contactSlug: string,
  page: number,
  pageSize: number,
  term: VoteTerm,
): Promise<[AgendaItem[], number]> {
  let agendaItemsResult: AgendaItem[] = [];

  if (Number.isNaN(page) || page < 1) {
    return [agendaItemsResult, 0];
  }
  if (Number.isNaN(pageSize) || pageSize < 1) {
    return [agendaItemsResult, 0];
  }
  if (!contactSlug) {
    return [agendaItemsResult, 0];
  }
  const db = createDB();

  agendaItemsResult = await getVotesByAgendaItemsForContact(
    db,
    contactSlug,
    page,
    pageSize,
    term,
  );
  const itemCountObj = await getTotalAgendaItemsForContact(
    db,
    contactSlug,
    term,
  );
  const itemCount = itemCountObj[0]['itemCount'];

  return [agendaItemsResult, itemCount];
}

async function getTotalAgendaItemsForContact(
  db: Kysely<DB>,
  contactSlug: string,
  term: VoteTerm,
): Promise<{ itemCount: number }[]> {
  const agendaItemCount = db
    .selectFrom('Votes')
    .innerJoin('Motions', (eb) =>
      eb
        .onRef('Votes.agendaItemNumber', '=', 'Motions.agendaItemNumber')
        .onRef('Votes.motionId', '=', 'Motions.motionId'),
    )
    // Ensure we only count items that have TMMIS data (summaries)
    .innerJoin('RawAgendaItemConsiderations', (eb) =>
      eb.onRef(
        'Votes.agendaItemNumber',
        '=',
        'RawAgendaItemConsiderations.reference',
      ),
    )
    .select((eb) => [
      eb.fn
        .count<number>('Votes.agendaItemNumber')
        .filterWhere('Votes.contactSlug', '=', contactSlug)
        .distinct()
        .as('itemCount'),
    ])
    .where((eb) => motionInTerm(eb, term))
    .execute();
  return agendaItemCount;
}

async function getVotesByAgendaItemsForContact(
  db: Kysely<DB>,
  contactSlug: string,
  page: number,
  pageSize: number,
  term: VoteTerm,
): Promise<AgendaItem[]> {
  const agendaItemsLimited = db
    .selectFrom((eb) =>
      eb
        .selectFrom('Votes')
        .innerJoin('Motions', (eb) =>
          eb
            .onRef('Votes.agendaItemNumber', '=', 'Motions.agendaItemNumber')
            .onRef('Votes.motionId', '=', 'Motions.motionId'),
        )
        .innerJoin('AgendaItems', (eb) =>
          eb.onRef(
            'Votes.agendaItemNumber',
            '=',
            'AgendaItems.agendaItemNumber',
          ),
        )
        // Ensure we only count items that have TMMIS data (summaries)
        .innerJoin('RawAgendaItemConsiderations', (eb) =>
          eb.onRef(
            'Votes.agendaItemNumber',
            '=',
            'RawAgendaItemConsiderations.reference',
          ),
        )
        .select(['Votes.agendaItemNumber', 'Motions.dateTime'])
        .where('Votes.contactSlug', '=', contactSlug)
        .where((eb) => motionInTerm(eb, term))
        .distinctOn('AgendaItems.agendaItemNumber')
        .orderBy('AgendaItems.agendaItemNumber')
        .orderBy('Motions.dateTime', 'desc')
        .as('votesFiltered'),
    )
    .selectAll()
    .orderBy('dateTime', 'desc')
    .orderBy('agendaItemNumber')
    .offset((page - 1) * pageSize)
    .limit(pageSize)
    .as('agendaItemsLimited');

  const rows = await db
    .with('OriginalSummaries', (eb) =>
      eb
        .selectFrom('RawAgendaItemConsiderations')
        .select(['reference', 'agendaItemSummary', 'itemStatus'])
        .distinctOn('reference')
        .orderBy('reference')
        .orderBy('meetingDate', 'desc'),
    )
    .with('AutoSummaries', (eb) =>
      eb
        .selectFrom('AiSummaries')
        .groupBy('AiSummaries.agendaItemNumber')
        .having(sql<number>`count(*)`, '=', 1)
        .select([
          'AiSummaries.agendaItemNumber',
          sql<string>`MIN("summary")`.as('aiSummary'),
        ]),
    )
    .with('AgendaItemsToUse', (eb) =>
      eb
        .selectFrom(agendaItemsLimited)
        .select(['agendaItemsLimited.agendaItemNumber']),
    )
    .selectFrom('Votes')
    .innerJoin('Motions', (eb) =>
      eb
        .onRef('Votes.agendaItemNumber', '=', 'Motions.agendaItemNumber')
        .onRef('Votes.motionId', '=', 'Motions.motionId'),
    )
    .innerJoin('AgendaItems', (eb) =>
      eb.onRef('Votes.agendaItemNumber', '=', 'AgendaItems.agendaItemNumber'),
    )
    .innerJoin('Committees', (eb) =>
      eb.onRef('Committees.committeeSlug', '=', 'Motions.committeeSlug'),
    )
    .innerJoin('OriginalSummaries', (eb) =>
      eb.onRef(
        'AgendaItems.agendaItemNumber',
        '=',
        'OriginalSummaries.reference',
      ),
    )
    .leftJoin('AutoSummaries', (eb) =>
      eb.onRef(
        'AgendaItems.agendaItemNumber',
        '=',
        'AutoSummaries.agendaItemNumber',
      ),
    )
    .where('Votes.contactSlug', '=', contactSlug)
    .where('Votes.agendaItemNumber', 'in', (eb) =>
      eb
        .selectFrom('AgendaItemsToUse')
        .select('AgendaItemsToUse.agendaItemNumber'),
    )
    .orderBy('Motions.dateTime', 'desc')
    .select([
      'AgendaItems.agendaItemNumber',
      'AgendaItems.agendaItemTitle',
      'Motions.motionType',
      'Motions.motionId',
      'Motions.voteDescription',
      'Motions.dateTime',
      'Motions.committeeSlug',
      'Committees.committeeName',
      'Votes.value',
      'Motions.result',
      'Motions.resultKind',
      'OriginalSummaries.agendaItemSummary',
      'OriginalSummaries.itemStatus',
      sql<string>`CONCAT("Motions"."yesVotes", '-', "Motions"."noVotes")`.as(
        'tally',
      ),
      'aiSummary',
    ])
    .execute();
  const agendaItemByNumber = new Map<string, AgendaItem>();
  for (const {
    agendaItemNumber,
    agendaItemTitle,
    agendaItemSummary,
    aiSummary,
    itemStatus,
    ...motion
  } of rows) {
    const agendaItem: AgendaItem = agendaItemByNumber.get(agendaItemNumber) ?? {
      agendaItemNumber,
      agendaItemTitle,
      agendaItemSummary,
      aiSummary,
      itemStatus,
      motions: [],
    };
    if (!agendaItem.motions.some((m) => m.motionId === motion.motionId)) {
      agendaItem.motions.push(motion);
    }
    agendaItemByNumber.set(agendaItemNumber, agendaItem);
  }
  return [...agendaItemByNumber.values()];
}
