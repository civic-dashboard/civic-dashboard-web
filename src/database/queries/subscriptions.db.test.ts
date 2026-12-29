import { createDB } from '@/database/kyselyDb';
import {
  getOrCreateSubscriber,
  getSubscriptionsByToken,
  refreshAllSubscriptionQueries,
  subscribeToSearch,
  unsubscribeFromSearch,
} from '@/database/queries/subscriptions';
import { sql } from 'kysely';
import { afterEach, describe, expect, it } from 'vitest';

const db = createDB();

const subscribers = () =>
  db.selectFrom('Subscribers').select(['id', 'email']).orderBy('id').execute();

const subscriptions = () =>
  db
    .selectFrom('Subscriptions')
    .select(['id', 'subscriberId', 'textQuery', 'tags', 'decisionBodyIds'])
    .orderBy('id')
    .execute();

// Whether each subscription's stored tsQuery matches the given text.
const queryMatches = async (text: string) =>
  (
    await db
      .selectFrom('Subscriptions')
      .select(
        sql<boolean>`to_tsvector('english', ${text}) @@ "tsQuery"`.as(
          'matches',
        ),
      )
      .orderBy('id')
      .execute()
  ).map(({ matches }) => matches);

// Makes the next matching row change fail, to test that a transaction
// rolls back the statements that ran before it.
const failRowChange = async (
  event: 'DELETE' | 'UPDATE',
  table: 'Subscribers' | 'Subscriptions',
  condition = 'TRUE',
) => {
  await sql`
    CREATE FUNCTION "testFail" () RETURNS TRIGGER LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'test failure'; END $$
  `.execute(db);
  await sql`
    CREATE TRIGGER "testFail" BEFORE ${sql.raw(event)} ON ${sql.table(table)} FOR EACH ROW WHEN (${sql.raw(condition)})
    EXECUTE FUNCTION "testFail" ()
  `.execute(db);
};

afterEach(async () => {
  await sql`
    DROP TRIGGER IF EXISTS "testFail" ON "Subscribers";

    DROP TRIGGER IF EXISTS "testFail" ON "Subscriptions";

    DROP FUNCTION IF EXISTS "testFail";
  `.execute(db);
});

const subscribe = (
  email: string,
  filters: {
    textQuery?: string;
    tags?: ('bikes' | 'dogs' | 'housing')[];
    decisionBodyIds?: number[];
  } = {},
) =>
  subscribeToSearch(db, {
    email,
    textQuery: filters.textQuery ?? '',
    tags: filters.tags ?? [],
    decisionBodyIds: filters.decisionBodyIds ?? [],
  });

describe('subscribeToSearch', () => {
  it('stores the subscriber and the search with sorted, deduplicated filters', async () => {
    const subscriber = await subscribe('ada@example.com', {
      textQuery: 'lanes',
      tags: ['housing', 'bikes', 'housing'],
      decisionBodyIds: [2560, 2462, 2560],
    });

    expect(await subscribers()).toEqual([
      { id: subscriber.id, email: 'ada@example.com' },
    ]);
    expect(await subscriptions()).toEqual([
      {
        id: 1,
        subscriberId: subscriber.id,
        textQuery: 'lanes',
        tags: ['bikes', 'housing'],
        decisionBodyIds: [2462, 2560],
      },
    ]);
    expect(subscriber.unsubscribeToken).toMatch(/^[0-9a-f]{32}$/);
  });

  it('stores a search query that matches the text and the tags', async () => {
    await subscribe('ada@example.com', { textQuery: 'lanes', tags: ['bikes'] });

    expect(await queryMatches('new bicycle lanes')).toEqual([true]);
    expect(await queryMatches('new bicycle parking')).toEqual([false]);
    expect(await queryMatches('new traffic lanes')).toEqual([false]);
  });

  it('stores no search query when there are no filters', async () => {
    await subscribe('ada@example.com');

    expect(
      await db.selectFrom('Subscriptions').select('tsQuery').execute(),
    ).toEqual([{ tsQuery: null }]);
  });

  it('reuses the subscriber for a second search with the same email', async () => {
    const first = await subscribe('ada@example.com', { tags: ['bikes'] });
    const second = await subscribe('ada@example.com', { tags: ['dogs'] });

    expect(second).toEqual(first);
    expect(await subscribers()).toHaveLength(1);
    expect(await subscriptions()).toMatchObject([
      { subscriberId: first.id, tags: ['bikes'] },
      { subscriberId: first.id, tags: ['dogs'] },
    ]);
  });

  it('stores the same search once, whatever order the filters are in', async () => {
    await subscribe('ada@example.com', {
      tags: ['bikes', 'dogs'],
      decisionBodyIds: [1, 2],
    });
    await subscribe('ada@example.com', {
      tags: ['dogs', 'bikes'],
      decisionBodyIds: [2, 1],
    });

    expect(await subscriptions()).toHaveLength(1);
  });

  it.each(['', '   '])(
    'rejects the empty email %j and stores nothing',
    async (email) => {
      await expect(subscribe(email)).rejects.toThrow('Email cannot be empty');

      expect(await subscribers()).toEqual([]);
      expect(await subscriptions()).toEqual([]);
    },
  );
});

describe('getOrCreateSubscriber', () => {
  it('returns the same subscriber on every call', async () => {
    const first = await getOrCreateSubscriber(db, 'ada@example.com');
    const second = await getOrCreateSubscriber(db, 'ada@example.com');

    expect(second).toEqual(first);
    expect(await subscribers()).toHaveLength(1);
  });

  it('creates one subscriber when many requests arrive at once', async () => {
    const results = await Promise.all(
      Array.from({ length: 10 }, () =>
        getOrCreateSubscriber(db, 'ada@example.com'),
      ),
    );

    expect(new Set(results.map(({ id }) => id)).size).toBe(1);
    expect(await subscribers()).toHaveLength(1);
  });
});

describe('unsubscribeFromSearch', () => {
  it('removes one search and keeps the subscriber while others remain', async () => {
    const { id, unsubscribeToken } = await subscribe('ada@example.com', {
      tags: ['bikes'],
    });
    await subscribe('ada@example.com', { tags: ['dogs'] });
    const [bikes] = await subscriptions();

    await unsubscribeFromSearch(db, {
      token: unsubscribeToken,
      subscriptionId: bikes.id,
    });

    expect(await subscriptions()).toMatchObject([{ tags: ['dogs'] }]);
    expect(await subscribers()).toEqual([{ id, email: 'ada@example.com' }]);
  });

  it('deletes the subscriber with their last search (#618)', async () => {
    const { unsubscribeToken } = await subscribe('ada@example.com');
    const [subscription] = await subscriptions();

    await unsubscribeFromSearch(db, {
      token: unsubscribeToken,
      subscriptionId: subscription.id,
    });

    expect(await subscriptions()).toEqual([]);
    expect(await subscribers()).toEqual([]);
  });

  it('deletes the subscriber when their last two searches are removed at once', async () => {
    const { unsubscribeToken } = await subscribe('ada@example.com', {
      tags: ['bikes'],
    });
    await subscribe('ada@example.com', { tags: ['dogs'] });
    const ids = (await subscriptions()).map(({ id }) => id);

    await Promise.all(
      ids.map((subscriptionId) =>
        unsubscribeFromSearch(db, { token: unsubscribeToken, subscriptionId }),
      ),
    );

    expect(await subscriptions()).toEqual([]);
    expect(await subscribers()).toEqual([]);
  });

  it('changes nothing for an unknown token', async () => {
    await subscribe('ada@example.com');
    const [subscription] = await subscriptions();

    await unsubscribeFromSearch(db, {
      token: 'not-a-token',
      subscriptionId: subscription.id,
    });

    expect(await subscriptions()).toHaveLength(1);
    expect(await subscribers()).toHaveLength(1);
  });

  it("does not remove another subscriber's search", async () => {
    const ada = await subscribe('ada@example.com');
    await subscribe('grace@example.com');
    const [, graceSubscription] = await subscriptions();

    await unsubscribeFromSearch(db, {
      token: ada.unsubscribeToken,
      subscriptionId: graceSubscription.id,
    });

    expect(await subscriptions()).toHaveLength(2);
    expect(await subscribers()).toHaveLength(2);
  });

  it('rolls back the removed search when deleting the subscriber fails', async () => {
    const { unsubscribeToken } = await subscribe('ada@example.com');
    const [subscription] = await subscriptions();
    await failRowChange('DELETE', 'Subscribers');

    await expect(
      unsubscribeFromSearch(db, {
        token: unsubscribeToken,
        subscriptionId: subscription.id,
      }),
    ).rejects.toThrow('test failure');

    expect(await subscriptions()).toEqual([subscription]);
    expect(await subscribers()).toHaveLength(1);
  });
});

describe('refreshAllSubscriptionQueries', () => {
  const breakQueries = () =>
    db
      .updateTable('Subscriptions')
      .set({ tsQuery: sql`to_tsquery('english', 'zzzz')` })
      .execute();

  it('recomputes every stored search query from its text and tags', async () => {
    await subscribe('ada@example.com', { textQuery: 'lanes' });
    await subscribe('grace@example.com', { tags: ['bikes'] });
    await breakQueries();

    await refreshAllSubscriptionQueries(db);

    expect(await queryMatches('new bicycle lanes')).toEqual([true, true]);
    expect(await queryMatches('zzzz')).toEqual([false, false]);
  });

  it('does nothing when there are no subscriptions', async () => {
    await expect(refreshAllSubscriptionQueries(db)).resolves.toBeUndefined();
  });

  it('leaves every query unchanged when updating one of them fails', async () => {
    await subscribe('ada@example.com', { textQuery: 'lanes' });
    await subscribe('grace@example.com', { tags: ['bikes'] });
    await breakQueries();
    const [, second] = await subscriptions();
    await failRowChange('UPDATE', 'Subscriptions', `NEW.id = ${second.id}`);

    await expect(refreshAllSubscriptionQueries(db)).rejects.toThrow(
      'test failure',
    );

    expect(await queryMatches('zzzz')).toEqual([true, true]);
  });
});

describe('getSubscriptionsByToken', () => {
  it("returns the subscriber and only that subscriber's searches", async () => {
    const ada = await subscribe('ada@example.com', { tags: ['bikes'] });
    await subscribe('grace@example.com', { tags: ['dogs'] });

    expect(await getSubscriptionsByToken(db, ada.unsubscribeToken)).toEqual({
      subscriber: {
        id: ada.id,
        email: 'ada@example.com',
        unsubscribeToken: ada.unsubscribeToken,
      },
      subscriptions: [
        { id: 1, textQuery: '', tags: ['bikes'], decisionBodyIds: [] },
      ],
    });
  });

  it('returns undefined for an unknown token', async () => {
    await subscribe('ada@example.com');

    expect(await getSubscriptionsByToken(db, 'not-a-token')).toBeUndefined();
  });
});
