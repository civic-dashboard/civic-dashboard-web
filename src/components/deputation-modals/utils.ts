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
