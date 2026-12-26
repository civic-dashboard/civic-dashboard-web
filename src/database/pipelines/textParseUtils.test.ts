import { expect, it } from 'vitest';
import { extractDataFromTitle } from '@/database/pipelines/textParseUtils';

it.each([
  'Transit service - Councillor Jane Doe',
  'Transit service - By Councillor Jane Doe',
])('keeps the mover and returns no seconder for "%s"', (title) => {
  expect(extractDataFromTitle(title)).toEqual({
    title: 'Transit service',
    movedBy: 'jane-doe',
    secondedBy: null,
  });
});

it.each([
  ['Councillor Alex Lee', ['alex-lee']],
  ['Councillor Alex Lee, and Councillor Sam Wu', ['alex-lee', 'sam-wu']],
])('keeps the listed seconders for "%s"', (names, expected) => {
  const result = extractDataFromTitle(
    `Transit service - Councillor Jane Doe, Seconded By ${names}`,
  );
  expect(result).toEqual({
    title: 'Transit service',
    movedBy: 'jane-doe',
    secondedBy: expected,
  });
});

it('keeps the seconder when no comma comes before "Seconded By"', () => {
  const result = extractDataFromTitle(
    'Transit service - Councillor Jane Doe Seconded By Councillor Alex Lee',
  );
  expect(result).toEqual({
    title: 'Transit service',
    movedBy: 'jane-doe',
    secondedBy: ['alex-lee'],
  });
});

it('keeps the seconder when no space follows the comma', () => {
  const result = extractDataFromTitle(
    'Transit service - By Councillor Jane Doe,seconded by Councillor Alex Lee',
  );
  expect(result).toEqual({
    title: 'Transit service',
    movedBy: 'jane-doe',
    secondedBy: ['alex-lee'],
  });
});

it('keeps the full title when nobody is named', () => {
  const result = extractDataFromTitle('Transit service - Weekend routes');
  expect(result).toEqual({
    title: 'Transit service - Weekend routes',
    movedBy: null,
    secondedBy: null,
  });
});
