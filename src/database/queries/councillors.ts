import { DB } from '@/database/allDbTypes';
import { Kysely } from 'kysely';

/**
 * Someone who has votes on record but isn't on council now. Name, photo, role
 * and ward come from their newest contact row. That row can be older than
 * their last term (someone who left mid-term may be missing from the next
 * contact file), so their last term comes from their votes instead.
 */
export const getFormerCouncilMember = async (
  db: Kysely<DB>,
  contactSlug: string,
) =>
  await db
    .selectFrom('RawContacts')
    .innerJoin(
      (eb) =>
        eb
          .selectFrom('RawVotes')
          .select(['contactSlug', eb.fn.max('term').as('lastTerm')])
          .where('contactSlug', '=', contactSlug)
          .groupBy('contactSlug')
          .as('LastVote'),
      (join) =>
        join.onRef('LastVote.contactSlug', '=', 'RawContacts.contactSlug'),
    )
    .select([
      'RawContacts.contactSlug',
      'RawContacts.contactName',
      'RawContacts.photoUrl',
      'RawContacts.primaryRole',
      'RawContacts.wardName',
      'RawContacts.wardId',
      'LastVote.lastTerm',
    ])
    .where('RawContacts.contactSlug', '=', contactSlug)
    .where((eb) =>
      eb.not(
        eb.exists(
          eb
            .selectFrom('CouncilMembers')
            .select('CouncilMembers.contactSlug')
            .where('CouncilMembers.contactSlug', '=', contactSlug),
        ),
      ),
    )
    .orderBy('RawContacts.term', 'desc')
    .limit(1)
    .executeTakeFirst();
