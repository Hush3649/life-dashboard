/** Made-up times for trying the page out. */
import type { Departure, Stop } from './data';
import type { Board } from './live';

const d = (line: string, to: string, inMin: number, more: Partial<Departure> & { late?: number } = {}) => ({ line, to, inMin, ...more });
const LIST: [Omit<Stop, 'order' | 'home' | 'lines'>, ReturnType<typeof d>[]][] = [
  [{ mode: 'bus', code: 'example1', name: 'Example Street' }, [d('22', 'Ocean Terminal', 2), d('16', 'Silverknowes', 5, { late: 3 }), d('10', 'Torphin', 11), d('22', 'Gyle Centre', 17, { live: false })]],
  [{ mode: 'tram', code: 'example2', name: 'Example Square' }, [d('T50', 'Newhaven', 4), d('T50', 'Edinburgh Airport', 9)]],
  [{ mode: 'rail', code: 'EDB', name: 'Edinburgh Waverley' }, [d('ScotRail', 'Glasgow Queen Street', 6, { platform: '14', via: 'via Falkirk High' }), d('LNER', 'London Kings Cross', 21, { platform: '2', late: 8, reason: 'A late running train in front of this one' }), d('ScotRail', 'North Berwick', 27, { state: 'cancelled' })]],
];
export const exampleStops: Stop[] = LIST.map(([s], i) => ({ ...s, lines: [], home: false, order: i }));
export const exampleBoards = (start: number): Board[] => LIST.map(([s, list]) => ({
  key: s.code, at: start,
  list: list.map(({ inMin, late = 0, ...x }, i) => { const at = Math.floor(start / 6e4 + inMin) * 6e4 + 3e4; return { id: String(i), due: at - late * 6e4, at, live: true, state: late ? 'late' as const : 'on' as const, ...x }; }),
}));
