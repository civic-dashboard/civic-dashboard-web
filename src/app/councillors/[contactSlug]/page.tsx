import { Metadata } from 'next';
import { notFound, redirect } from 'next/navigation';
import { createDB } from '@/database/kyselyDb';
import { getFormerCouncilMember } from '@/database/queries/councillors';
import CouncillorBio from '@/app/councillors/[contactSlug]/components/CouncillorBio';
import CouncillorVoteContent from '@/app/councillors/[contactSlug]/components/CouncillorVoteContent';
import { Kysely } from 'kysely';
import { DB } from '@/database/allDbTypes';
import { Page } from '@/components/ui/page';
import { getCachedDecisionBodies } from '@/logic/decisionBodies';
import { getCurrentTermId } from '@/logic/councilTerm';
import { defaultVoteTerm, parseVoteTerm } from '@/logic/voteTerm';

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
async function getCouncillorOrMayor(db: Kysely<DB>, contactSlug: string) {
  const councillor = await getCouncillor(db, contactSlug);
  if (councillor) return { role: 'Councillor' as const, ...councillor };
  const mayor = await getMayor(db, contactSlug);
  if (mayor) return { role: 'Mayor' as const, ...mayor };
  return undefined;
}

// Agenda items link every voter here, including people who have left council,
// so send them to the page for the last term they served.
async function redirectFormerMemberOrNotFound(
  db: Kysely<DB>,
  contactSlug: string,
  page: number,
): Promise<never> {
  const former = await getFormerCouncilMember(db, contactSlug);
  if (former) {
    const query = page > 1 ? `?page=${page}` : '';
    redirect(`/councillors/terms/${former.lastTerm}/${contactSlug}${query}`);
  }
  notFound();
}

export async function generateMetadata(props: {
  searchParams: Promise<{ page?: string }>;
  params: Promise<ParamsType>;
}): Promise<Metadata> {
  const params = await props.params;
  const db = createDB();
  const contact = await getCouncillorOrMayor(db, params.contactSlug);
  if (!contact) {
    const page = parseInt((await props.searchParams).page || '1', 10);
    return redirectFormerMemberOrNotFound(db, params.contactSlug, page);
  }
  return {
    title: `Voting record for ${contact.contactName} – Civic Dashboard`,
  };
}
export default async function CouncillorVotePage(props: {
  searchParams: Promise<{ page?: string; term?: string }>;
  params: Promise<ParamsType>;
}) {
  const searchParams = await props.searchParams;
  const currentPage = parseInt(searchParams.page || '1', 10);
  const term = parseVoteTerm(searchParams.term ?? null) ?? defaultVoteTerm;
  const { contactSlug } = await props.params;

  const db = createDB();
  const [contact, decisionBodies] = await Promise.all([
    getCouncillorOrMayor(db, contactSlug),
    getCachedDecisionBodies(),
  ]);
  if (!contact) {
    return redirectFormerMemberOrNotFound(db, contactSlug, currentPage);
  }

  const currentTermId = getCurrentTermId(decisionBodies);
  const committees = Object.values(decisionBodies)
    .filter(
      (body) =>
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
        term={term}
      />
    </Page>
  );
}
