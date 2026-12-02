import { DecisionBody } from '@/api/decisionBody';
import { createDB } from '@/database/kyselyDb';
import {
  getDecisionBodies,
  getDecisionBody,
  upsertDecisionBodies,
} from '@/database/queries/decisionBodies';
import { describe, expect, it } from 'vitest';

const db = createDB();

const decisionBody = (overrides: Partial<DecisionBody> = {}): DecisionBody => ({
  decisionBodyId: 2462,
  committeeCodeId: 1,
  termId: 8,
  decisionBodyName: 'City Council',
  email: 'clerk@toronto.ca',
  dbdyStatusCd: 'A',
  webpostInd: 'Y',
  decisionBodyPublishLabelCd: 'CC',
  committeeCode: { committeeCodeId: 1, committeeCode: 'CC' },
  decisionBodyType: { tier: 1 },
  term: {
    termId: 8,
    termType: 'C',
    trmStartDate: Date.UTC(2022, 10, 15),
    trmEndDate: Date.UTC(2026, 10, 14),
  },
  members: [],
  ...overrides,
});

const storedRows = () =>
  db
    .selectFrom('DecisionBodies')
    .select([
      'decisionBodyId',
      'termId',
      'decisionBodyName',
      'email',
      'decisionBodyPublishLabelCd',
    ])
    .orderBy('decisionBodyId')
    .execute();

describe('upsertDecisionBodies', () => {
  it('stores each body with its full payload', async () => {
    const council = decisionBody();
    const committee = decisionBody({
      decisionBodyId: 2560,
      decisionBodyName: 'Executive Committee',
      decisionBodyPublishLabelCd: 'EX',
    });

    await upsertDecisionBodies(db, [council, committee]);

    expect(await storedRows()).toEqual([
      {
        decisionBodyId: 2462,
        termId: 8,
        decisionBodyName: 'City Council',
        email: 'clerk@toronto.ca',
        decisionBodyPublishLabelCd: 'CC',
      },
      {
        decisionBodyId: 2560,
        termId: 8,
        decisionBodyName: 'Executive Committee',
        email: 'clerk@toronto.ca',
        decisionBodyPublishLabelCd: 'EX',
      },
    ]);
    expect(await getDecisionBodies(db)).toEqual({
      2462: council,
      2560: committee,
    });
  });

  it('updates an existing body instead of adding a second row', async () => {
    await upsertDecisionBodies(db, [decisionBody()]);
    const before = await db
      .selectFrom('DecisionBodies')
      .select('updatedAt')
      .executeTakeFirstOrThrow();

    const renamed = decisionBody({
      termId: 9,
      decisionBodyName: 'Toronto City Council',
      email: undefined,
      decisionBodyPublishLabelCd: 'TCC',
    });
    await upsertDecisionBodies(db, [renamed]);

    expect(await storedRows()).toEqual([
      {
        decisionBodyId: 2462,
        termId: 9,
        decisionBodyName: 'Toronto City Council',
        email: null,
        decisionBodyPublishLabelCd: 'TCC',
      },
    ]);
    expect(await getDecisionBody(db, 2462)).toEqual(renamed);
    const after = await db
      .selectFrom('DecisionBodies')
      .select('updatedAt')
      .executeTakeFirstOrThrow();
    expect(after.updatedAt.getTime()).toBeGreaterThanOrEqual(
      before.updatedAt.getTime(),
    );
  });

  it('keeps the last copy when the same body appears twice in one call', async () => {
    await upsertDecisionBodies(db, [
      decisionBody({ decisionBodyName: 'First copy' }),
      decisionBody({ decisionBodyName: 'Last copy' }),
    ]);

    expect(await storedRows()).toMatchObject([
      { decisionBodyId: 2462, decisionBodyName: 'Last copy' },
    ]);
  });

  it('does nothing for an empty list', async () => {
    await upsertDecisionBodies(db, []);

    expect(await storedRows()).toEqual([]);
  });

  it('stores every body when there are more than one batch of 50', async () => {
    const bodies = Array.from({ length: 120 }, (_, i) =>
      decisionBody({
        decisionBodyId: i + 1,
        decisionBodyName: `Body ${i + 1}`,
      }),
    );

    await upsertDecisionBodies(db, bodies);

    const rows = await storedRows();
    expect(rows).toHaveLength(120);
    expect(rows[119]).toMatchObject({
      decisionBodyId: 120,
      decisionBodyName: 'Body 120',
    });
  });
});

describe('getDecisionBody', () => {
  it('returns undefined for an unknown id', async () => {
    await upsertDecisionBodies(db, [decisionBody()]);

    expect(await getDecisionBody(db, 9999)).toBeUndefined();
  });
});

describe('getDecisionBodies', () => {
  it('returns an empty object when there are no bodies', async () => {
    expect(await getDecisionBodies(db)).toEqual({});
  });
});
