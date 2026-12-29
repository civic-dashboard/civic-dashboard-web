'use client';

import { DecisionBody } from '@/api/decisionBody';
import { logAnalytics } from '@/api/analytics';
import { Dialog, DialogTrigger, DialogContent } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { AgendaItem } from '@/database/queries/agendaItems';
import { ReadonlyTextField } from '@/components/deputation-modals/ReadOnlyTextField';
import {
  makePublicParticipationUrl,
  PublicParticipationAction,
} from '@/components/deputation-modals/utils';
import { ExternalLink } from '@/components/ExternalLink';
import { ExternalLink as ExternalLinkIcon } from 'lucide-react';
import { ReactNode } from 'react';

interface Props {
  agendaItem: AgendaItem;
  decisionBody: DecisionBody;
  trigger: ReactNode;
  heading: string;
  action: PublicParticipationAction;
  actionLabel: string;
  analyticsEvent: string;
  children: ReactNode;
}

export function PublicParticipationModal({
  agendaItem,
  decisionBody,
  trigger,
  heading,
  action,
  actionLabel,
  analyticsEvent,
  children,
}: Props) {
  const formattedDate = new Date(agendaItem.meetingDate).toLocaleString(
    'default',
    {
      month: 'long',
      day: 'numeric',
      year: 'numeric',
      timeZone: 'America/Toronto',
    },
  );

  return (
    <Dialog>
      <DialogTrigger asChild>{trigger}</DialogTrigger>
      <DialogContent className="flex flex-col w-full md:max-w-4xl max-h-screen overflow-y-auto">
        <h1 className="text-2xl leading-snug">
          {heading}
          <br />
          <span className="inline-block font-semibold pt-1">
            {agendaItem.agendaItemTitle}
          </span>
        </h1>
        {children}
        <div className="mb-4">
          <ReadonlyTextField
            id="agendaRef"
            label="Agenda reference #:"
            value={agendaItem.reference}
          />
          <ReadonlyTextField
            id="meetingDate"
            label="Meeting date:"
            value={formattedDate}
          />
          <ReadonlyTextField
            id="decisionBody"
            label="Decision body:"
            value={decisionBody.decisionBodyName}
          />
        </div>
        <p className="text-sm mb-2">
          This opens the City of Toronto&rsquo;s official form for this agenda
          item in a new tab.
        </p>
        <div className="flex gap-2 mb-4">
          <Button asChild size="md">
            <ExternalLink
              href={makePublicParticipationUrl(agendaItem.reference, action)}
              onClick={() => logAnalytics(analyticsEvent)}
            >
              <ExternalLinkIcon />
              {actionLabel}
            </ExternalLink>
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
