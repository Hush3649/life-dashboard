// Sets the desktop orb up the way a person does, updates it, then removes it, and checks that nothing is left. Windows only, for a spare machine.
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { spawn } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
const folder = join(process.env.LOCALAPPDATA, 'LifeDashboardOrb'), link = join(process.env.APPDATA, 'Microsoft/Windows/Start Menu/Programs/Startup/Life dashboard orb.lnk');
let key = null, looks = 0, gone = false, hold = null; const api = createServer(async (q, r) => { let t = ''; for await (const c of q) t += c; const b = JSON.parse(t); const a = q.url.endsWith('orb_join') ? b.invite === 'good' && !!(key = b.secret) : await look(b); r.writeHead(200, { 'content-type': 'application/json' }); r.end(JSON.stringify(a)); }).listen(4271, '127.0.0.1');
async function look(b) { assert.equal(b.secret, key); looks++; if (hold) await hold; return gone ? { state: 'gone' } : { state: 'on', at: null, glance: null }; }
const wait = (ms) => new Promise((done) => setTimeout(done, ms)), until = async (what, why) => { for (let i = 0; i < 75; i++) { if (what()) return; await wait(200); } assert.fail(why); };
const run = (args, keys) => new Promise(done => { const p = spawn('powershell.exe', ['-NoProfile', '-STA', '-ExecutionPolicy', 'Bypass', '-File', 'public/desktop-orb.ps1', '-Server', 'http://127.0.0.1:4271', ...args]); let out = ''; p.stdout.on('data', d => { out += d; }); p.stderr.on('data', d => { out += d; }); p.stdin.end(keys); p.on('exit', () => { console.log(out); done(out); }); });
assert.match(await run(['-Invite', 'bad'], '\n'), /run out/); assert(!existsSync(folder), 'a bad line leaves nothing');
assert.match(await run(['-Invite', 'good'], '\n'), /Ready/); assert(existsSync(link) && !readFileSync(join(folder, 'key.txt'), 'utf8').includes(key));
await until(() => looks > 0, 'the running copy asks the server it was set up with');
assert.match(await run([], '\n\n'), /Ready/);
assert.match(await run([], 'R\n\n'), /Removed/); assert(!existsSync(link) && !existsSync(folder), 'nothing left');
// Disconnected on the dashboard at the very moment it is being updated: either way it goes quietly, and leaves nothing.
for (const ms of [350, 450, 550, 700, 1000]) {
  let free; looks = 0; gone = false; hold = new Promise((done) => { free = done; });
  assert.match(await run(['-Invite', 'good'], '\n'), /Ready/); await until(() => looks > 0, 'it asks');
  const update = run([], '\n\n'); await wait(ms); gone = true; free();
  assert.match(await update, /Ready|disconnected|Copy the line/); await until(() => !existsSync(folder) && !existsSync(link), 'it took itself off');
}
console.log('Setting up and removing passed'); api.close(); process.exit(0);
