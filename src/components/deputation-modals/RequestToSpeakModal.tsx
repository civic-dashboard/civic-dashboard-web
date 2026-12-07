'use client';

import { DecisionBody } from '@/api/decisionBody';
import { AgendaItem } from '@/database/queries/agendaItems';
import { HelpCircle } from 'lucide-react';
import { ReactNode } from 'react';
import { PublicParticipationModal } from '@/components/deputation-modals/PublicParticipationModal';
import { ExternalLink } from '@/components/ExternalLink';

interface Props {
  agendaItem: AgendaItem;
  decisionBody: DecisionBody;
  trigger: ReactNode;
}

export function RequestToSpeakModal({
  agendaItem,
  decisionBody,
  trigger,
}: Props) {
  return (
    <PublicParticipationModal
      agendaItem={agendaItem}
      decisionBody={decisionBody}
      trigger={trigger}
      heading="Request to speak on"
      action="speaking-request"
      actionLabel="Request to Speak"
      analyticsEvent="Request to Speak selected"
    >
      <div className="mb-4 border rounded p-4 bg-blue-900/50">
        <h2 className="text-lg flex items-center">
          <HelpCircle className="mr-2" /> What does requesting to speak mean?
        </h2>
        <p className="mt-2">
          When you request to speak, you are requesting to go to the meeting to
          share your comments live, in a short 3-5 minute speech, in person or
          over video conference. Anyone can do this -- even if you are not
          eligible to vote in the city. It is your right as a constituent!
        </p>
        <p className="mt-4">
          By requesting to speak, your name, e-mail, mailing address becomes
          part of the record of the meeting. The meetings are full-day events,
          usually 9:30 am to 4 pm. The day of the meeting, your name will appear
          on the &ldquo;Speakers List&rdquo;, which is posted online; this gives
          you an idea of when it will be your turn to speak. Your speech will
          appear in the live broadcast and video archive of the meeting.
        </p>
        <p className="mt-4">
          To learn more about speaking to committees, visit{' '}
          <ExternalLink
            href="https://toronto.ca/council"
            className="classic-link"
          >
            toronto.ca/council
          </ExternalLink>
          .
        </p>
      </div>
    </PublicParticipationModal>
  );
}
