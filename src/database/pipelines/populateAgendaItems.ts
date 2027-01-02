import { fetchAgendaItems } from '@/api/agendaItem';
import {
  acquireCategoryWriteLock,
  inTransaction,
  insertAgendaItems,
  syncAgendaItemSubjectTermsAndCategories,
} from '@/database/queries/agendaItems';
import { Kysely } from 'kysely';
import { DB } from '@/database/allDbTypes';
export const populateAgendaItems = async (
  db: Kysely<DB>,
  start: Date,
  end: Date,
) => {
  let insertedCount = BigInt(0);
  let current = start;
  while (current < end) {
    const nextMonth = new Date(current);
    nextMonth.setMonth(nextMonth.getMonth() + 1);
    console.log(`fetching from ${current} to ${nextMonth}`);
    const agendaItems = await fetchAgendaItems({
      start: current,
      end: nextMonth > end ? end : nextMonth,
    });
    if (agendaItems.length > 0) {
      const { batchInsertedCount, subjectTermsCount, categoriesCount } =
        await inTransaction(db, async (trx) => {
          await acquireCategoryWriteLock(trx);
          const result = await insertAgendaItems(trx, agendaItems);
          const synced = await syncAgendaItemSubjectTermsAndCategories(
            trx,
            agendaItems,
          );
          return {
            batchInsertedCount: result[0].numInsertedOrUpdatedRows ?? BigInt(0),
            ...synced,
          };
        });
      insertedCount += batchInsertedCount;
      console.log(`${subjectTermsCount} normalized subject terms synced`);
      console.log(`Updated ${categoriesCount} categories`);
    }
    console.log('inserted:', insertedCount);

    current = nextMonth;

    if (current < end) {
      // wait a second before fetching again to avoid overloading the TMMIS API
      await new Promise((resolve) => setTimeout(resolve, 1000));
    }
  }
};
