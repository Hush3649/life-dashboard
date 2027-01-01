/** Money is kept as whole pence, so nothing drifts through rounding. */
export type Pence = number;
const full = new Intl.NumberFormat('en-GB', { style: 'currency', currency: 'GBP' });
const whole = new Intl.NumberFormat('en-GB', { style: 'currency', currency: 'GBP', maximumFractionDigits: 0 });
const minus = (s: string) => s.replace('-', '−');
export const money = (p: Pence) => minus(full.format((Math.round(p) || 0) / 100));
/** Without the pennies, for charts and estimates. */
export const pounds = (p: Pence) => minus(whole.format(Math.round(p / 100) || 0));
export const signed = (p: Pence) => (p > 0 ? `+${money(p)}` : money(p));

/** Reads "£1,234.50", "-5", "(12.00)", "20.00 DR" and "12,50". Anything else is null. */
export const parseMoney = (text: string): Pence | null => {
  let s = text.trim().replace(/[−–]/g, '-').replace(/£|GBP|\s|'/gi, '');
  let sign = 1;
  const brackets = s.match(/^\((.+)\)$/);
  if (brackets) { s = brackets[1]; sign = -1; }
  const side = s.match(/(CR|DR|D|C)$/i);
  if (side) { s = s.slice(0, -side[0].length); if (/^d/i.test(side[0])) sign = -1; }
  if (/-$/.test(s)) s = `-${s.slice(0, -1)}`;
  if (/^[+-]?\d{1,3}(\.\d{3})*,\d{1,2}$/.test(s) || /^[+-]?\d+,\d{1,2}$/.test(s)) s = s.replaceAll('.', '').replace(',', '.');
  else if (/^[+-]?\d{1,3}(,\d{3})+(\.\d*)?$/.test(s)) s = s.replaceAll(',', '');
  if (!/^[+-]?(\d+\.?\d*|\.\d+)$/.test(s)) return null;
  return Math.round(+s * 100) * sign || 0;
};
/** How an amount is shown inside an input. */
export const moneyInput = (p: Pence | null | undefined) => (p === null || p === undefined ? '' : (p / 100).toFixed(2).replace(/\.00$/, ''));
/** `relative` in the middle of a sentence: "today" loses its capital, "Sunday" and "13 Jan" keep theirs. */
export const midSentence = (s: string) => s.replace(/^(Today|Tomorrow|Yesterday)$/, w => w.toLowerCase());
