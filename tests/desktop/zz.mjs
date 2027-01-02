
import { createServer } from 'node:http'; import { spawn } from 'node:child_process'; import { existsSync, readFileSync, readdirSync } from 'node:fs'; import { join } from 'node:path';
const folder = join(process.env.LOCALAPPDATA, 'LifeDashboardOrb'), t = () => new Date().toISOString().slice(11, 23);
const api = createServer(async (q, r) => { let x = ''; for await (const c of q) x += c; const b = JSON.parse(x), a = q.url.endsWith('orb_join') ? b.invite === 'good' : { state: 'on', at: null, glance: null }; console.log(t(), q.url, JSON.stringify(a)); r.writeHead(200, { 'content-type': 'application/json' }); r.end(JSON.stringify(a)); }).listen(4271, '127.0.0.1');
const run = (args, keys) => new Promise(d => { const p = spawn('powershell.exe', ['-NoProfile', '-STA', '-ExecutionPolicy', 'Bypass', '-File', 'public/desktop-orb.ps1', '-Server', 'http://127.0.0.1:4271', ...args]); let o = ''; p.stdout.on('data', x => { o += x; }); p.stderr.on('data', x => { o += x; }); p.stdin.end(keys); p.on('exit', () => d(o)); });
let bad = 0; const end = Date.now() + 200000;
for (let i = 0; i < 40 && Date.now() < end && bad < 3; i++) { console.log(t(), '#', i);
  await run(['-Invite', 'bad'], '\n'); const a = await run(['-Invite', 'good'], '\n'), b = await run([], '\n\n'), c = await run([], 'R\n\n');
  if (!/Ready/.test(a) || !/Ready/.test(b) || !/Removed/.test(c) || existsSync(folder)) { bad++; console.log('BAD', i, a, b, c, existsSync(folder) && readdirSync(folder)); } }
console.log('bad', bad); console.log(readFileSync(join(process.env.TEMP, 'orb-trace.txt'), 'utf8')); process.exit(0);
