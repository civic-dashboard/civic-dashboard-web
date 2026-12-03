import { describe, expect, it } from 'vitest';
import { makePublicParticipationUrl } from '@/components/deputation-modals/utils';

describe('makePublicParticipationUrl', () => {
  it('builds the speaking request URL from the agenda item reference', () => {
    expect(makePublicParticipationUrl('2027.EX1.4', 'speaking-request')).toBe(
      'https://secure.toronto.ca/council/#/public-participation/2027.EX1.4/speaking-request',
    );
  });

  it('builds the comments URL from the agenda item reference', () => {
    expect(makePublicParticipationUrl('2027.EX1.4', 'comments')).toBe(
      'https://secure.toronto.ca/council/#/public-participation/2027.EX1.4/comments',
    );
  });
});
