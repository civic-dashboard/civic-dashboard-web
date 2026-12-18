import { describe, expect, it } from 'vitest';
import {
  defaultVoteTerm,
  getVoteTermDates,
  parseVoteTerm,
} from '@/logic/voteTerm';

describe('parseVoteTerm', () => {
  it('uses the current term when the parameter is missing', () => {
    expect(parseVoteTerm(null)).toBe(defaultVoteTerm);
    expect(defaultVoteTerm).toBe('2026-2030');
  });

  it.each(['2026-2030', '2022-2026', 'all'])('accepts %s', (term) => {
    expect(parseVoteTerm(term)).toBe(term);
  });

  it.each(['', 'ALL', '2018-2022', '2026'])('rejects %j', (term) => {
    expect(parseVoteTerm(term)).toBeUndefined();
  });
});

describe('getVoteTermDates', () => {
  it('starts the current term where the previous one ends', () => {
    expect(getVoteTermDates('2022-2026').end).toBe(
      getVoteTermDates('2026-2030').start,
    );
  });

  it('puts the last 2022-2026 vote and first 2026-2030 vote in their terms', () => {
    // Dates of the last and first votes in each term's Open Data file.
    const previous = getVoteTermDates('2022-2026');
    const current = getVoteTermDates('2026-2030');
    expect('2026-08-05' < previous.end!).toBe(true);
    expect('2026-11-19' >= current.start!).toBe(true);
    expect('2022-11-23' >= previous.start!).toBe(true);
  });

  it('does not limit dates for all terms', () => {
    expect(getVoteTermDates('all')).toEqual({
      start: undefined,
      end: undefined,
    });
  });
});
