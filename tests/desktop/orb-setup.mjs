// Sets the desktop orb up the way a person does, updates it, then removes it, and checks that nothing is left. Windows only, for a spare machine.
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { spawn } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
const folder = join(process.env.LOCALAPPDATA, 'LifeDashboardOrb'), link = join(process.env.APPDATA, 'Microsoft/Windows/Start Menu/Programs/Startup/Life dashboard orb.lnk');
let key = null; const api = createServer(async (q, r) => { let t = ''; for await (const c of q) t += c; const b = JSON.parse(t); const a = q.url.endsWith('orb_join') ? b.invite === 'good' && !!(key = b.secret) : { state: 'on', at: null, glance: null }; r.writeHead(200, { 'content-type': 'application/json' }); r.end(JSON.stringify(a)); }).listen(4271, '127.0.0.1');
const run = (args, keys) => new Promise(done => { const p = spawn('powershell.exe', ['-NoProfile', '-STA', '-ExecutionPolicy', 'Bypass', '-File', 'public/desktop-orb.ps1', '-Server', 'http://127.0.0.1:4271', ...args]); let out = ''; p.stdout.on('data', d => { out += d; }); p.stderr.on('data', d => { out += d; }); p.stdin.end(keys); p.on('exit', () => { console.log(out); done(out); }); });
assert.match(await run(['-Invite', 'bad'], '\n'), /run out/); assert(!existsSync(folder), 'a bad line leaves nothing');
assert.match(await run(['-Invite', 'good'], '\n'), /Ready/); assert(existsSync(link) && !readFileSync(join(folder, 'key.txt'), 'utf8').includes(key));
assert.match(await run([], '\n\n'), /Ready/);
assert.match(await run([], 'R\n\n'), /Removed/); assert(!existsSync(link) && !existsSync(folder), 'nothing left');
console.log('Setting up and removing passed'); api.close(); process.exit(0);
