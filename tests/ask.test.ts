import { expect, test } from 'vitest';
import { readAsk } from '../src/core/ask';

const T = '2027-01-15', span = (q: string) => { const s = readAsk(q, T).span; return s && [s.from, s.to, s.label]; };
test('the days a question names', () => {
  expect(span('how much did i spend last month?')).toEqual(['2026-12-01', '2026-12-31', 'last month']);
  expect(span('steps yesterday')).toEqual(['2027-01-14', '2027-01-14', 'yesterday']);
  expect(span('spent this week')).toEqual(['2027-01-11', '2027-01-17', 'this week']);
  expect(span('sleep in the last 7 days')).toEqual(['2027-01-09', T, 'in the last 7 days']);
  expect(span('spent in november')).toEqual(['2026-11-01', '2026-11-30', 'in November 2026']);
  expect(span('spent in january')).toEqual(['2027-01-01', '2027-01-31', 'in January 2027']);
  expect(span('groceries since october')).toEqual(['2026-10-01', T, 'since October 2026']);
  expect(span('income 2026')).toEqual(['2026-01-01', '2026-12-31', 'in 2026']);
  expect(span('due next week')).toEqual(['2027-01-18', '2027-01-24', 'next week']);
});
test('words that only look like months are left alone', () => {
  expect(span('march to the shops')).toBeNull();
  expect(span('may bank holiday')).toBeNull();
  expect(span('marmalade')).toBeNull();
  expect(span('decorate the hall')).toBeNull();
});
test('the words left over', () => {
  expect(readAsk('How much did I spend on groceries last month?', T).without('spen')).toEqual(['groceries']);
  expect(readAsk("When's the MOT due", T).words).toEqual(['mot', 'due']);
});
