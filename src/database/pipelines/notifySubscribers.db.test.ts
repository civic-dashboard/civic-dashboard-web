import { sendSubscriptionUpdateEmail } from '@/backend/emails/sendSubscriptionUpdateEmail';
import { createDB } from '@/database/kyselyDb';
import { notifySubscribers } from '@/database/pipelines/notifySubscribers';
import { insertAgendaItems } from '@/database/queries/agendaItems';
import { subscribeToSearch } from '@/database/queries/subscriptions';
import { agendaItem, insertAgendaItemRows } from '@/database/testDb';
import { afterEach, describe, expect, it, vi } from 'vitest';

// These tests check the transaction around the sends, not the email itself.
vi.mock('@/backend/emails/sendSubscriptionUpdateEmail', () => ({
  sendSubscriptionUpdateEmail: vi.fn(),
}));
const sendEmail = vi.mocked(sendSubscriptionUpdateEmail);

const db = createDB();

afterEach(() => {
  sendEmail.mockReset();
});

const insertItems = () =>
  insertAgendaItemRows(db, [
    agendaItem({
      reference: '2026.CC1.1',
      agendaItemTitle: 'Bike lanes on Bloor Street',
    }),
    agendaItem({
      reference: '2026.CC1.2',
      agendaItemId: 2,
      agendaItemTitle: 'Bike parking at Union Station',
    }),
  ]);

const subscribe = (email: string, textQuery: string) =>
  subscribeToSearch(db, { email, textQuery, tags: [], decisionBodyIds: [] });

const notificationSent = async () =>
  (
    await db
      .selectFrom('RawAgendaItemConsiderations')
      .select('notificationSent')
      .orderBy('reference')
      .execute()
  ).map((row) => row.notificationSent);

const sentTo = () =>
  sendEmail.mock.calls.map(([{ to, props }]) => ({
    to,
    references: props.items.map((item) => item.reference).sort(),
  }));

describe('notifySubscribers', () => {
  it('emails each subscriber their new items once, then marks the items notified', async () => {
    await insertItems();
    const ada = await subscribe('ada@example.com', 'bike');
    await subscribe('grace@example.com', 'bloor');

    await notifySubscribers(db);

    const decisionBodies = sendEmail.mock.calls[0][0].props.decisionBodies;
    expect(decisionBodies).toBeDefined();
    expect(sendEmail.mock.calls[1][0].props.decisionBodies).toBe(
      decisionBodies,
    );
    expect(
      sentTo().sort((a, b) => String(a.to).localeCompare(String(b.to))),
    ).toEqual([
      { to: 'ada@example.com', references: ['2026.CC1.1', '2026.CC1.2'] },
      { to: 'grace@example.com', references: ['2026.CC1.1'] },
    ]);
    const adaEmail = sendEmail.mock.calls.find(
      ([{ to }]) => to === 'ada@example.com',
    )![0];
    expect(adaEmail.props.unsubscribeToken).toBe(ada.unsubscribeToken);
    expect(adaEmail.props.filters).toEqual([
      { textQuery: 'bike', tags: [], decisionBodyIds: [] },
    ]);
    expect(adaEmail.idempotencyKey).toMatch(
      /^subscription-update\/\d{4}-\d{2}-\d{2}\/[0-9a-f]{64}$/,
    );
    expect(await notificationSent()).toEqual([true, true]);
  });

  it.each([
    { scenario: 'an insert', updates: [] },
    {
      scenario: 'an insert and an update to the item being emailed',
      updates: [agendaItem({ agendaItemTitle: 'Updated title' })],
    },
  ])('defers new items during $scenario', async ({ updates }) => {
    await insertAgendaItemRows(db, [agendaItem()]);
    await subscribe('ada@example.com', '');
    sendEmail.mockImplementationOnce(async () => {
      await insertAgendaItems(db, [
        ...updates,
        agendaItem({ reference: '2026.CC1.2', agendaItemId: 2 }),
      ]);
    });

    await notifySubscribers(db);
    expect(await notificationSent()).toEqual([true, false]);

    await notifySubscribers(db);
    expect(sentTo()).toEqual([
      { to: 'ada@example.com', references: ['2026.CC1.1'] },
      { to: 'ada@example.com', references: ['2026.CC1.2'] },
    ]);
    expect(sendEmail.mock.calls[1][0].idempotencyKey).not.toBe(
      sendEmail.mock.calls[0][0].idempotencyKey,
    );
    expect(await notificationSent()).toEqual([true, true]);
  });

  it('keeps the same key when a re-import only changes item status', async () => {
    await insertAgendaItemRows(db, [agendaItem()]);
    await subscribe('ada@example.com', '');
    sendEmail.mockRejectedValueOnce(new Error('Send failed'));
    await expect(notifySubscribers(db)).rejects.toThrow('Send failed');

    await insertAgendaItems(db, [agendaItem({ itemStatus: 'DEFERRED' })]);
    await notifySubscribers(db);

    expect(sendEmail.mock.calls[1][0].idempotencyKey).toBe(
      sendEmail.mock.calls[0][0].idempotencyKey,
    );
  });

  it('keeps tied items in ID order across a same-day re-import', async () => {
    const items = Array.from({ length: 10 }, (_, index) =>
      agendaItem({
        agendaItemId: index + 1,
        reference: `2026.CC1.${index + 1}`,
      }),
    );
    await insertAgendaItemRows(db, items);
    await subscribe('ada@example.com', '');
    const ordered = await db
      .selectFrom('RawAgendaItemConsiderations')
      .select('reference')
      .orderBy('id')
      .execute();
    sendEmail.mockRejectedValueOnce(new Error('Send failed'));
    await expect(notifySubscribers(db)).rejects.toThrow('Send failed');

    await insertAgendaItems(db, items.reverse());
    await notifySubscribers(db);

    const [first, retry] = sendEmail.mock.calls.map(([email]) => email);
    expect(first.props.items.map((item) => item.reference)).toEqual(
      ordered.map((item) => item.reference),
    );
    expect(retry).toEqual(first);
  });

  it('sends nothing on a second run', async () => {
    await insertItems();
    await subscribe('ada@example.com', 'bike');
    await notifySubscribers(db);
    sendEmail.mockClear();

    await notifySubscribers(db);

    expect(sendEmail).not.toHaveBeenCalled();
  });

  it('sends one email listing every search that matched', async () => {
    await insertItems();
    await subscribe('ada@example.com', 'bloor');
    await subscribe('ada@example.com', 'parking');

    await notifySubscribers(db);

    expect(sentTo()).toEqual([
      { to: 'ada@example.com', references: ['2026.CC1.1', '2026.CC1.2'] },
    ]);
    const filters = sendEmail.mock.calls[0][0].props.filters;
    expect(filters.map((filter) => filter.textQuery).sort()).toEqual([
      'bloor',
      'parking',
    ]);
  });

  it('marks items notified even when no one subscribes to them', async () => {
    await insertItems();

    await notifySubscribers(db);

    expect(sendEmail).not.toHaveBeenCalled();
    expect(await notificationSent()).toEqual([true, true]);
  });

  it('rolls back and leaves every item pending when a send fails partway', async () => {
    await insertItems();
    await subscribe('ada@example.com', 'bike');
    await subscribe('grace@example.com', 'bike');
    sendEmail
      .mockResolvedValueOnce(undefined)
      .mockRejectedValueOnce(new Error('Resend is down'));

    await expect(notifySubscribers(db)).rejects.toThrow('Resend is down');

    expect(sendEmail).toHaveBeenCalledTimes(2);
    expect(await notificationSent()).toEqual([false, false]);
  });
});
