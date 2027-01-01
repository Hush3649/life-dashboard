/** Reads the amount at the start of an ingredient line, to scale recipes and add up a shopping list. */
const FRACTIONS: Record<string, number> = { '¼': 1 / 4, '½': 1 / 2, '¾': 3 / 4, '⅓': 1 / 3, '⅔': 2 / 3, '⅛': 1 / 8 };
const F = Object.keys(FRACTIONS).join('');
const NUM = `(?:\\d+\\s*[${F}]|\\d+\\s+\\d+/\\d+|\\d+/\\d+|[${F}]|\\d+(?:\\.\\d+)?)`;
const LINE = new RegExp(`^(${NUM})(?:(\\s*(?:-|–|to)\\s*)(${NUM}))?(.*)$`, 'i');

const value = (s: string): number => {
  const sign = [...s].find(c => c in FRACTIONS);
  if (sign) return (parseFloat(s) || 0) + FRACTIONS[sign];
  return s.trim().split(/\s+/).reduce((n, p) => { const [a, b] = p.split('/').map(Number); return n + (b ? a / b : a); }, 0);
};
export const showNumber = (n: number): string => {
  const whole = Math.floor(n + 1e-6), rest = n - whole;
  const sign = Object.keys(FRACTIONS).find(k => Math.abs(FRACTIONS[k] - rest) < 0.01);
  if (sign && n < 20) return `${whole || ''}${sign}`;
  return String(n >= 20 ? Math.round(n) : Math.round(n * 10) / 10 || Math.round(n * 100) / 100);
};

/** "200g flour" times 1.5 is "300g flour". Lines without an amount at the start stay as they are. */
export const scaleLine = (line: string, by: number): string => {
  const m = by === 1 ? null : LINE.exec(line.trim());
  // "1 x 400g tin" scales the count, never the size of the tin.
  if (!m || !Number.isFinite(value(m[1]))) return line;
  return `${showNumber(value(m[1]) * by)}${m[3] ? `${m[2]}${showNumber(value(m[3]) * by)}` : ''}${m[4]}`;
};

const UNITS: Record<string, string> = {};
for (const [unit, names] of Object.entries({
  g: 'g gram grams', kg: 'kg kilo kilos', ml: 'ml', l: 'l litre litres', tsp: 'tsp teaspoon teaspoons', tbsp: 'tbsp tablespoon tablespoons',
  cup: 'cup cups', oz: 'oz', lb: 'lb lbs', tin: 'tin tins', can: 'can cans', pack: 'pack packs packet packets', clove: 'clove cloves', bunch: 'bunch bunches', slice: 'slice slices',
})) for (const n of names.split(' ')) UNITS[n] = unit;
const METRIC: Record<string, [string, number]> = { kg: ['g', 1000], l: ['ml', 1000] };

interface Amount { n: number; unit: string; name: string }
const plain = (s: string) => s.toLowerCase().replace(/\s+/g, ' ').trim();
const read = (line: string): Amount | null => {
  const m = LINE.exec(line.trim());
  if (!m || m[3] || !Number.isFinite(value(m[1]))) return null;
  const [, word = '', rest = ''] = /^\s*([a-z]+)\b\.?\s*(.*)$/i.exec(m[4]) ?? [];
  const unit = UNITS[word.toLowerCase()];
  if (!unit) return /^\s+[a-z]/i.test(m[4]) ? { n: value(m[1]), unit: '', name: plain(m[4]) } : null;
  const [base, times] = METRIC[unit] ?? [unit, 1];
  return rest ? { n: value(m[1]) * times, unit: base, name: plain(rest.replace(/^of\s+/i, '')) } : null;
};
/** The two lines as one, or null if they are different things. */
export const combine = (a: string, b: string): string | null => {
  const x = read(a), y = read(b);
  if (!x || !y) return !x && !y && plain(a) === plain(b) ? a : null;
  if (x.unit !== y.unit || x.name !== y.name) return null;
  const n = x.n + y.n;
  // Keep the spelling of the first line when only its number changes.
  const same = LINE.exec(a.trim())!;
  if (!(x.unit in { g: 1, ml: 1 })) return `${showNumber(n)}${same[4]}`;
  const name = /^\s*[a-z]+\b\.?\s*(?:of\s+)?(.*)$/i.exec(same[4])![1];
  return n >= 1000 ? `${Math.round(n / 10) / 100}${x.unit === 'g' ? 'kg' : ' l'} ${name}` : `${showNumber(n)}${x.unit} ${name}`;
};
