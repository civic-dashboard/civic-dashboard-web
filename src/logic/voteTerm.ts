// Council terms start on 15 November of an election year, and a motion's
// date always falls inside one term, so votes are split by motion date.
// Dates are YYYY-MM-DD, compared with the first 10 characters of
// Motions.dateTime. `end` is exclusive.
const voteTermDates = {
  '2026-2030': { start: '2026-11-15', end: undefined },
  '2022-2026': { start: '2022-11-15', end: '2026-11-15' },
  all: { start: undefined, end: undefined },
} as const;

export type VoteTerm = keyof typeof voteTermDates;

export const voteTermOptions: { term: VoteTerm; label: string }[] = [
  { term: '2026-2030', label: '2026–2030' },
  { term: '2022-2026', label: '2022–2026' },
  { term: 'all', label: 'All terms' },
];

export const defaultVoteTerm: VoteTerm = '2026-2030';

/**
 * Returns the term named by a `term` query parameter: the default term when
 * the parameter is missing, or undefined when it isn't a known term.
 */
export function parseVoteTerm(value: string | null): VoteTerm | undefined {
  if (value === null) return defaultVoteTerm;
  return voteTermOptions.find((option) => option.term === value)?.term;
}

export function getVoteTermDates(term: VoteTerm): {
  start?: string;
  end?: string;
} {
  return voteTermDates[term];
}
