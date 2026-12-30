import { createDB } from '@/database/kyselyDb';
import { getFormerCouncilMember } from '@/database/queries/councillors';
import { insertVotesAndContacts, rawContact, rawVote } from '@/database/testDb';
import { describe, expect, it } from 'vitest';

const db = createDB();

// The newest contact file is 2026-2030, so only Grace is on council now.
// Ada's newest contact row is 2018-2022, but she voted in 2022-2026.
const insertFixtures = async () => {
  await insertVotesAndContacts(db, {
    contacts: [
      rawContact({
        term: '2018-2022',
        photoUrl: 'https://example.com/ada.jpg',
      }),
      rawContact({
        contactName: 'Grace Hopper',
        contactSlug: 'grace-hopper',
        term: '2026-2030',
        wardId: '2',
        wardName: 'Etobicoke Centre',
        wardSlug: 'etobicoke-centre',
      }),
      rawContact({
        contactName: 'Alan Turing',
        contactSlug: 'alan-turing',
        primaryRole: 'Mayor',
        term: '2018-2022',
        wardId: null,
        wardName: null,
        wardSlug: null,
      }),
      rawContact({
        contactName: 'Edsger Dijkstra',
        contactSlug: 'edsger-dijkstra',
        term: '2018-2022',
      }),
    ],
    votes: [
      rawVote({ term: '2022-2026' }),
      rawVote({
        contactName: 'Grace Hopper',
        contactSlug: 'grace-hopper',
        term: '2026-2030',
      }),
      rawVote({
        contactName: 'Alan Turing',
        contactSlug: 'alan-turing',
        term: '2022-2026',
      }),
      rawVote({
        contactName: 'Katherine Johnson',
        contactSlug: 'katherine-johnson',
        term: '2022-2026',
      }),
    ],
  });
};

describe('getFormerCouncilMember', () => {
  it('takes the last term from their votes, not their newest contact row', async () => {
    await insertFixtures();

    expect(await getFormerCouncilMember(db, 'ada-lovelace')).toEqual({
      contactSlug: 'ada-lovelace',
      contactName: 'Ada Lovelace',
      photoUrl: 'https://example.com/ada.jpg',
      primaryRole: 'Councillor',
      wardName: 'Etobicoke North',
      wardId: '1',
      lastTerm: '2022-2026',
    });
  });

  it('returns former mayors with their role', async () => {
    await insertFixtures();

    expect(await getFormerCouncilMember(db, 'alan-turing')).toMatchObject({
      primaryRole: 'Mayor',
      lastTerm: '2022-2026',
    });
  });

  it.each([
    ['someone on council now', 'grace-hopper'],
    ['a contact with no votes', 'edsger-dijkstra'],
    ['a voter with no contact row', 'katherine-johnson'],
    ['an unknown slug', 'nobody'],
  ])('returns nothing for %s', async (_, contactSlug) => {
    await insertFixtures();

    expect(await getFormerCouncilMember(db, contactSlug)).toBeUndefined();
  });
});
