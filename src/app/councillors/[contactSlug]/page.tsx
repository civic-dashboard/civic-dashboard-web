import { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { createDB } from '@/database/kyselyDb';
import CouncillorBio, {
  ContactBioInfo,
} from '@/app/councillors/[contactSlug]/components/CouncillorBio';
import CouncillorVoteContent from '@/app/councillors/[contactSlug]/components/CouncillorVoteContent';
import { Kysely } from 'kysely';
import { DB } from '@/database/allDbTypes';
import { Page } from '@/components/ui/page';
import { getCachedDecisionBodies } from '@/logic/decisionBodies';
import { getCurrentTermId } from '@/logic/councilTerm';

type ParamsType = {
  contactSlug: string;
};

export const revalidate = 3600;

export async function generateStaticParams(): Promise<ParamsType[]> {
  const db = createDB();
  const councillors = await db
    .selectFrom('Councillors')
    .select(['contactSlug'])
    .execute();
  const mayors = await db
    .selectFrom('Mayors')
    .select(['contactSlug'])
    .execute();
  return [...councillors, ...mayors];
}

async function getCouncillor(db: Kysely<DB>, contactSlug: string) {
  return await db
    .selectFrom('Councillors')
    .innerJoin('Contacts', (eb) =>
      eb.onRef('Contacts.contactSlug', '=', 'Councillors.contactSlug'),
    )
    .innerJoin('Wards', (eb) =>
      eb.onRef('Wards.wardSlug', '=', 'Councillors.wardSlug'),
    )
    .select([
      'Councillors.contactSlug',
      'Contacts.contactName',
      'Contacts.email',
      'Contacts.phone',
      'Contacts.photoUrl',
      'Wards.wardName',
      'Wards.wardId',
    ])
    .where('Councillors.contactSlug', '=', contactSlug)
    .executeTakeFirst();
}

async function getMayor(db: Kysely<DB>, contactSlug: string) {
  return await db
    .selectFrom('Mayors')
    .innerJoin('Contacts', (eb) =>
      eb.onRef('Contacts.contactSlug', '=', 'Mayors.contactSlug'),
    )
    .select([
      'Contacts.contactSlug',
      'contactName',
      'phone',
      'photoUrl',
      'email',
    ])
    .where('Mayors.contactSlug', '=', contactSlug)
    .executeTakeFirst();
}
// Someone who has left council but has votes on record. Their newest contact
// row can be older than their last term (e.g. if they left mid-term before the
// next contact file was published), so the term comes from their votes.
async function getFormerMember(db: Kysely<DB>, contactSlug: string) {
  return await db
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
      'RawContacts.contactName',
      'RawContacts.photoUrl',
      'RawContacts.primaryRole',
      'RawContacts.wardName',
      'RawContacts.wardId',
      'LastVote.lastTerm',
    ])
    .where('RawContacts.contactSlug', '=', contactSlug)
    .orderBy('RawContacts.term', 'desc')
    .limit(1)
    .executeTakeFirst();
}

async function getCouncillorOrMayor(
  db: Kysely<DB>,
  contactSlug: string,
): Promise<ContactBioInfo | undefined> {
  const councillor = await getCouncillor(db, contactSlug);
  if (councillor) return { role: 'Councillor' as const, ...councillor };
  const mayor = await getMayor(db, contactSlug);
  if (mayor) return { role: 'Mayor' as const, ...mayor };
  const former = await getFormerMember(db, contactSlug);
  if (former) {
    // Their old email and phone now belong to whoever holds the office.
    const { primaryRole, lastTerm, ...rest } = former;
    return {
      ...rest,
      role: primaryRole === 'Mayor' ? 'Mayor' : 'Councillor',
      email: null,
      phone: null,
      formerTerm: lastTerm,
    };
  }
  return undefined;
}

export async function generateMetadata(props: {
  params: Promise<ParamsType>;
}): Promise<Metadata> {
  const params = await props.params;
  const db = createDB();
  const contact = await getCouncillorOrMayor(db, params.contactSlug);
  if (!contact) {
    notFound();
  }
  return {
    title: `Voting record for ${contact.contactName} – Civic Dashboard`,
  };
}
export default async function CouncillorVotePage(props: {
  searchParams: Promise<{ page?: string }>;
  params: Promise<ParamsType>;
}) {
  const currentPage = parseInt((await props.searchParams).page || '1', 10);
  const { contactSlug } = await props.params;

  const db = createDB();
  const [contact, decisionBodies] = await Promise.all([
    getCouncillorOrMayor(db, contactSlug),
    getCachedDecisionBodies(),
  ]);
  if (!contact) {
    notFound();
  }

  const currentTermId = getCurrentTermId(decisionBodies);
  const committees = Object.values(decisionBodies)
    .filter(
      (body) =>
        // The committee list only covers the current term
        !contact.formerTerm &&
        body.termId === currentTermId &&
        //Everyone is already part of council so we don't want to just list "City Council"
        body.decisionBodyPublishLabelCd !== 'COUNCIL' &&
        //Not an ideal matching technique but we get our list of contacts (councillors/mayor) from OpenData (which has no ID) vs the committee data which comes from TMMIS
        body.members.some(
          (m) =>
            `${m.firstName.trim()} ${m.lastName.trim()}` ===
            contact.contactName.trim(),
        ),
    )
    .map((c) => ({
      decisionBodyId: c.decisionBodyId,
      decisionBodyName: c.decisionBodyName,
    }))
    .sort((a, b) => a.decisionBodyName.localeCompare(b.decisionBodyName));

  return (
    <Page>
      <CouncillorBio contact={contact} committees={committees} />
      <CouncillorVoteContent
        currentPage={currentPage}
        contactSlug={contactSlug}
      />
    </Page>
  );
}
