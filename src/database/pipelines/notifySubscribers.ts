import { createHash } from 'node:crypto';
import { Kysely } from 'kysely';
import { DB } from '@/database/allDbTypes';
import {
  getPendingConsiderationIds,
  getSubscribersToNotify,
  setAgendaItemsToNotified,
} from '@/database/queries/agendaItems';
import { getDecisionBodies } from '@/database/queries/decisionBodies';
import { sendSubscriptionUpdateEmail } from '@/backend/emails/sendSubscriptionUpdateEmail';
import {
  areSearchFiltersIdentical,
  SubscribableSearchFilters,
} from '@/logic/search';
import { TagEnum } from '@/constants/tags';

// Sends happen inside one transaction, so a failed send rolls back the whole
// run. The key lets a same-day rerun skip identical updates already sent.
// Resend keeps keys for 24 hours, so it won't stop a repeat on the next night.
// Hash the email and updates to stay under Resend's 256-character key limit.
const subscriptionUpdateKey = (
  runDate: string,
  email: string,
  props: Parameters<typeof sendSubscriptionUpdateEmail>[0]['props'],
) => {
  const content = JSON.stringify({
    unsubscribeToken: props.unsubscribeToken,
    filters: props.filters,
    items: props.items.map(
      ({ reference, agendaItemTitle, agendaItemSummary }) => ({
        reference,
        agendaItemTitle,
        agendaItemSummary,
      }),
    ),
  });
  const hash = createHash('sha256').update(email).update(content).digest('hex');
  return `subscription-update/${runDate}/${hash}`;
};

export const notifySubscribers = async (db: Kysely<DB>) => {
  const runDate = new Date().toISOString().slice(0, 10);
  await db.transaction().execute(async (db) => {
    // Include unmatched items in this run, but leave later imports for the next one.
    const pendingIds = await getPendingConsiderationIds(db);
    const emailsToSend = await getSubscribersToNotify(db, pendingIds);

    const groupedBySubscriber = emailsToSend.reduce(
      (acc, next) => {
        if (!acc[next.email]) {
          acc[next.email] = [];
        }
        acc[next.email].push(next);
        return acc;
      },
      {} as Record<string, typeof emailsToSend>,
    );

    console.log(
      `Sending emails to ${Object.keys(groupedBySubscriber).length} subscribers!`,
    );

    const decisionBodies = await getDecisionBodies(db);
    for (const subscriberUpdates of Object.values(groupedBySubscriber)) {
      const dedupedFilters = subscriberUpdates
        .map((update) => ({
          textQuery: update.textQuery,
          tags: update.tags as TagEnum[],
          decisionBodyIds: update.decisionBodyIds,
        }))
        .reduce((acc, update) => {
          if (
            acc.some((otherUpdate) =>
              areSearchFiltersIdentical(update, otherUpdate),
            )
          ) {
            return acc;
          }
          acc.push(update);
          return acc;
        }, [] as SubscribableSearchFilters[]);

      const { email, unsubscribeToken } = subscriberUpdates[0];
      const props = {
        unsubscribeToken,
        items: subscriberUpdates,
        filters: dedupedFilters,
        decisionBodies,
      };
      await sendSubscriptionUpdateEmail({
        to: email,
        props,
        idempotencyKey: subscriptionUpdateKey(runDate, email, props),
      });

      await new Promise((resolve) => setTimeout(resolve, 1000));
    }

    await setAgendaItemsToNotified(db, pendingIds);
  });
};
