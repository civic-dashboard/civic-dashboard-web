import { describe, expect, it } from 'vitest';
import { DecisionBody } from '@/api/decisionBody';
import {
  canRequestToSpeak,
  makePublicParticipationUrl,
} from '@/components/deputation-modals/utils';

const decisionBodyWithCode = (committeeCode: string) =>
  ({
    committeeCode: { committeeCodeId: 1, committeeCode },
  }) as DecisionBody;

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

describe('canRequestToSpeak', () => {
  it('is false for City Council', () => {
    expect(canRequestToSpeak(decisionBodyWithCode('CC'))).toBe(false);
  });

  it('is true for committees and boards', () => {
    expect(canRequestToSpeak(decisionBodyWithCode('EX'))).toBe(true);
    expect(canRequestToSpeak(decisionBodyWithCode('PA'))).toBe(true);
  });
});
