import { DecisionBody } from '@/api/decisionBody';

const PUBLIC_PARTICIPATION_BASE_URL =
  'https://secure.toronto.ca/council/#/public-participation/';

export type PublicParticipationAction = 'speaking-request' | 'comments';

// The City's public participation forms are keyed by the agenda item
// reference, e.g. 2027.EX1.4 (year, committee meeting code, item number).
export const makePublicParticipationUrl = (
  agendaItemReference: string,
  action: PublicParticipationAction,
) =>
  `${PUBLIC_PARTICIPATION_BASE_URL}${encodeURIComponent(agendaItemReference)}/${action}`;

// The City's speaking request form doesn't accept requests for City Council
// items (committee code CC), only for its committees and boards. Comments are
// accepted for both.
export const canRequestToSpeak = (decisionBody: DecisionBody) =>
  decisionBody.committeeCode?.committeeCode !== 'CC';
