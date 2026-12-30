import { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { createDB } from '@/database/kyselyDb';
import { getFormerCouncilMember } from '@/database/queries/councillors';
import CouncillorBio from '@/app/councillors/[contactSlug]/components/CouncillorBio';
import CouncillorVoteContent from '@/app/councillors/[contactSlug]/components/CouncillorVoteContent';
import { Page } from '@/components/ui/page';
import { parseVoteTerm } from '@/logic/voteTerm';

type ParamsType = {
  term: string;
  contactSlug: string;
};

export const revalidate = 3600;

// For now this only covers people who have left council, on the last term
// they voted in.
async function getFormerMemberForTerm({ term, contactSlug }: ParamsType) {
  const member = await getFormerCouncilMember(createDB(), contactSlug);
  if (!member || member.lastTerm !== term) return undefined;
  return member;
}

export async function generateMetadata(props: {
  params: Promise<ParamsType>;
}): Promise<Metadata> {
  const params = await props.params;
  const member = await getFormerMemberForTerm(params);
  if (!member) {
    notFound();
  }
  return {
    title: `Voting record for ${member.contactName} (${params.term}) – Civic Dashboard`,
  };
}

export default async function PastTermCouncillorPage(props: {
  searchParams: Promise<{ page?: string }>;
  params: Promise<ParamsType>;
}) {
  const currentPage = parseInt((await props.searchParams).page || '1', 10);
  const params = await props.params;
  const member = await getFormerMemberForTerm(params);
  const term = parseVoteTerm(params.term);
  if (!member || !term) {
    notFound();
  }

  // Their old email and phone now belong to whoever holds the office, and
  // committee members are only available for the current term.
  const shared = {
    contactName: member.contactName,
    photoUrl: member.photoUrl,
    email: null,
    phone: null,
    formerTerm: member.lastTerm,
  };
  const contact =
    member.primaryRole === 'Mayor'
      ? { ...shared, role: 'Mayor' as const }
      : {
          ...shared,
          role: 'Councillor' as const,
          wardName: member.wardName,
          wardId: member.wardId,
        };

  return (
    <Page>
      <CouncillorBio contact={contact} committees={[]} />
      <CouncillorVoteContent
        currentPage={currentPage}
        contactSlug={member.contactSlug}
        term={term}
        showTermSelector={false}
      />
    </Page>
  );
}
