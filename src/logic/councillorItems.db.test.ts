import { createDB } from '@/database/kyselyDb';
import {
  agendaItem,
  insertAgendaItemRows,
  insertVotesAndContacts,
  rawContact,
  rawVote,
} from '@/database/testDb';
import { getCouncillorItemsPaginated } from '@/logic/councillorItems';
import { describe, expect, it } from 'vitest';

const db = createDB();

// Ada voted on three items, but only two have TMMIS data.
// Grace voted on a fourth item.
const insertFixtures = async () => {
  await insertVotesAndContacts(db, {
    contacts: [
      rawContact(),
      rawContact({ contactName: 'Grace Hopper', contactSlug: 'grace-hopper' }),
    ],
    votes: [
      rawVote({
        agendaItemNumber: '2026.CC1.1',
        agendaItemTitle: 'Bike lanes',
        motionId: 'motion-1',
        dateTime: '2026-01-15 10:00 AM',
        result: 'Carried, 20-5',
        movedBy: 'Ada Lovelace',
      }),
      // Different movers give the item two rows in the AgendaItems view.
      rawVote({
        agendaItemNumber: '2026.CC1.1',
        agendaItemTitle: 'Bike lanes',
        motionId: 'motion-2',
        motionType: 'Amend Item',
        dateTime: '2026-01-15 11:00 AM',
        result: 'Lost, 10-15',
        vote: 'No',
        movedBy: 'Grace Hopper',
      }),
      rawVote({
        agendaItemNumber: '2026.CC2.1',
        agendaItemTitle: 'Housing plan',
        motionId: 'motion-3',
        dateTime: '2026-02-20 10:00 AM',
        result: 'Carried, 22-3',
        committeeName: 'Executive Committee',
        committeeSlug: 'executive-committee',
      }),
      rawVote({
        agendaItemNumber: '2026.CC3.1',
        agendaItemTitle: 'No TMMIS data',
        motionId: 'motion-4',
        dateTime: '2026-03-05 10:00 AM',
      }),
      rawVote({
        agendaItemNumber: '2026.CC4.1',
        agendaItemTitle: "Grace's item",
        motionId: 'motion-5',
        contactSlug: 'grace-hopper',
        contactName: 'Grace Hopper',
      }),
    ],
  });
  await insertAgendaItemRows(db, [
    agendaItem({
      reference: '2026.CC1.1',
      meetingId: 1,
      meetingDate: Date.UTC(2025, 11, 1),
      agendaItemSummary: '<p>Old summary</p>',
      itemStatus: 'DEFERRED',
    }),
    agendaItem({
      reference: '2026.CC1.1',
      meetingId: 2,
      agendaItemId: 2,
      meetingDate: Date.UTC(2026, 0, 15),
      agendaItemSummary: '<p>Bike lanes summary</p>',
      itemStatus: 'ADOPTED',
    }),
    agendaItem({
      reference: '2026.CC2.1',
      meetingId: 3,
      agendaItemId: 3,
      agendaItemSummary: '<p>Housing summary</p>',
      itemStatus: 'AMENDED',
    }),
    agendaItem({ reference: '2026.CC4.1', meetingId: 4, agendaItemId: 4 }),
  ]);
  await db
    .insertInto('AiSummaries')
    .values([
      { agendaItemNumber: '2026.CC2.1', summary: 'AI housing summary' },
      // Two summaries for one item are ambiguous, so neither is shown.
      { agendaItemNumber: '2026.CC1.1', summary: 'First' },
      { agendaItemNumber: '2026.CC1.1', summary: 'Second' },
    ])
    .execute();
};

describe('getCouncillorItemsPaginated', () => {
  it("returns the councillor's items with TMMIS data, newest vote first", async () => {
    await insertFixtures();

    const [items, count] = await getCouncillorItemsPaginated(
      'ada-lovelace',
      1,
      10,
      'all',
    );

    expect(Number(count)).toBe(2);
    expect(items).toEqual([
      {
        agendaItemNumber: '2026.CC2.1',
        agendaItemTitle: 'Housing plan',
        agendaItemSummary: '<p>Housing summary</p>',
        aiSummary: 'AI housing summary',
        itemStatus: 'AMENDED',
        motions: [
          {
            motionType: 'Adopt Item',
            motionId: 'motion-3',
            voteDescription: 'Majority Required',
            dateTime: '2026-02-20 10:00 AM',
            committeeSlug: 'executive-committee',
            committeeName: 'Executive Committee',
            value: 'Yes',
            result: 'Carried, 22-3',
            resultKind: 'Carried',
            tally: '22-3',
          },
        ],
      },
      {
        agendaItemNumber: '2026.CC1.1',
        agendaItemTitle: 'Bike lanes',
        agendaItemSummary: '<p>Bike lanes summary</p>',
        aiSummary: null,
        itemStatus: 'ADOPTED',
        motions: [
          expect.objectContaining({
            motionId: 'motion-2',
            value: 'No',
            resultKind: 'Lost',
            tally: '10-15',
          }),
          expect.objectContaining({
            motionId: 'motion-1',
            value: 'Yes',
            resultKind: 'Carried',
            tally: '20-5',
          }),
        ],
      },
    ]);
  });

  it.each([
    [1, ['2026.CC2.1']],
    [2, ['2026.CC1.1']],
    [3, []],
  ])('returns page %i of one item each', async (page, expected) => {
    await insertFixtures();

    const [items, count] = await getCouncillorItemsPaginated(
      'ada-lovelace',
      page,
      1,
      'all',
    );

    expect(items.map((item) => item.agendaItemNumber)).toEqual(expected);
    expect(Number(count)).toBe(2);
  });

  it('returns nothing for a councillor with no votes', async () => {
    await insertFixtures();

    const [items, count] = await getCouncillorItemsPaginated(
      'alan-turing',
      1,
      10,
      'all',
    );

    expect(items).toEqual([]);
    expect(Number(count)).toBe(0);
  });

  it.each([
    ['page 0', 'ada-lovelace', 0, 10],
    ['a NaN page', 'ada-lovelace', NaN, 10],
    ['page size 0', 'ada-lovelace', 1, 0],
    ['a NaN page size', 'ada-lovelace', 1, NaN],
    ['an empty contact slug', '', 1, 10],
  ])('returns nothing for %s', async (_, contactSlug, page, pageSize) => {
    await insertFixtures();

    expect(
      await getCouncillorItemsPaginated(contactSlug, page, pageSize, 'all'),
    ).toEqual([[], 0]);
  });
});
