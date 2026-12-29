'use client';

import { DecisionBody } from '@/api/decisionBody';
import { AgendaItem } from '@/database/queries/agendaItems';
import { HelpCircle } from 'lucide-react';
import { ReactNode } from 'react';
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from '@/components/ui/accordion';
import { PublicParticipationModal } from '@/components/deputation-modals/PublicParticipationModal';

interface Props {
  agendaItem: AgendaItem;
  decisionBody: DecisionBody;
  trigger: ReactNode;
}

export function SubmitCommentModal({
  agendaItem,
  decisionBody,
  trigger,
}: Props) {
  return (
    <PublicParticipationModal
      agendaItem={agendaItem}
      decisionBody={decisionBody}
      trigger={trigger}
      heading="Submit a comment for"
      action="comments"
      actionLabel="Submit a Comment"
      analyticsEvent="Submit a Comment selected"
    >
      <div className="mb-4 border rounded p-4 bg-blue-900/50">
        <h2 className="text-lg flex items-center">
          <HelpCircle className="mr-2" /> What does submitting a comment mean?
        </h2>
        <p className="mt-2">
          Submitting a comment lets you share your views on this item in writing
          with the decision body before it meets. Your comments are added to the
          agenda for the meeting, so members can read them before they vote.
          Anyone can do this -- even if you are not eligible to vote in the
          city.
        </p>
        <p className="mt-4">
          Your comments and the personal information you include will form part
          of the public record, and your name will be listed as a correspondent
          on agendas and minutes of City Council or its committees. Agendas and
          minutes are posted online and your name may be indexed by search
          engines like Google.
        </p>
        <Accordion type="multiple" className="mt-2">
          <AccordionItem value="comment-help" className="border-none">
            <AccordionTrigger>Tips for writing a comment</AccordionTrigger>
            <AccordionContent>
              <CommentHelpContent />
            </AccordionContent>
          </AccordionItem>
        </Accordion>
      </div>
    </PublicParticipationModal>
  );
}

function CommentHelpContent() {
  return (
    <div className="text-base text-sm space-y-2">
      <p>Describe:</p>
      <ul className="list-disc">
        <li className="ml-4">
          <b>Who you are:</b> Your name, where you live (if relevant), and any
          relevant communities you are part of
        </li>
        <li className="ml-4">
          <b>Your relationship to the item:</b> Why do you care about it? How
          does it affect you? Why do you think it&rsquo;s important?
        </li>
        <li className="ml-4">
          <b>What you want:</b> What would you like this committee to do? Do you
          want them to vote yes or no on this item? Do you want them to
          amend/change it in some way?
        </li>
      </ul>
      <h3 className="font-semibold">Example:</h3>
      <p>
        My name is Lisa Michaels, I&rsquo;m a 20 year resident of the High Park
        neighbourhood, and I&rsquo;m a lifelong birder and animal lover.
      </p>
      <p>
        This item is meant to protect wildlife, and yet it will greatly increase
        the level of noise in High Park, which scares and disorients birds,
        damages the ecosystem, and makes the park less enjoyable for everyone!
        Parks are about bringing people and nature together, and this would do
        the opposite.
      </p>
      <p>
        I ask that this committee either vote No on this item, or find a way to
        amend it that does not increase the level of noise in the park. My
        family, my birding group and I will be following this committee&rsquo;s
        actions closely!
      </p>
    </div>
  );
}
