import { expect, test } from 'vitest';
import { read, showing, place, pause } from '../src/player/read';

const now = 1e12;
const answer = (more = {}, track = {}) => ({ state: 'on', seen: 2, age: 10, artKey: 'k', playing: { sessions: [{ app: 'a', name: 'Spotify', title: 'Song', artist: 'Band', playing: true, length: 200, at: 50, next: true, ...track }] }, ...more });
test('a playing track moves on by itself and stops at its end', () => {
  const l = read(answer(), now, null), t = l.tracks[0];
  expect(place(t, l.since, now)).toBe(60);
  expect(place(t, l.since, now + 1e6)).toBe(200);
  expect(place({ ...t, playing: false }, l.since, now + 5000)).toBe(50);
});
test('the cover is kept until a new one is sent', () => {
  expect(read(answer(), now, 'old').art).toBe('old');
  expect(read(answer({ art: 'new' }), now, 'old').art).toBe('new');
  expect(read(answer({ art: null }), now, 'old').art).toBeNull();
});
test('the card goes when the laptop sleeps, nothing is open, or it was paused long ago', () => {
  expect(showing(read(answer(), now, null), now)).toHaveLength(1);
  expect(showing(read(answer({ seen: 90 }), now, null), now)).toHaveLength(0);
  expect(showing(read(answer({ seen: null }), now, null), now)).toHaveLength(0);
  expect(showing(read(answer({ playing: null }), now, null), now)).toHaveLength(0);
  expect(showing(read(answer({ age: 3600 }, { playing: false }), now, null), now)).toHaveLength(0);
  expect(showing(read(answer({ age: 60 }, { playing: false }), now, null), now)).toHaveLength(1);
  expect(showing(null, now)).toHaveLength(0);
});
test('odd answers are safe, and it looks less often when there is less to see', () => {
  expect(read(null, now, null).state).toBe('none');
  expect(read({ state: 'on', seen: 1, playing: { sessions: [{ title: 5 }, null, { title: 'x', length: 'y' }] } }, now, null).tracks).toMatchObject([{ title: 'x', length: 0, at: 0, app: '' }]);
  expect(pause(read(answer(), now, null))).toBeLessThan(pause(read(answer({ playing: null }), now, null)));
});
