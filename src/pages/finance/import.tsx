import { useMemo, useState } from 'preact/hooks';
import { attempt, confirmBox, Dialog, Field, toast, Toggle } from '../../core/ui';
import { remove } from '../../core/store';
import { addDays, fmtFull, fmtShort } from '../../core/dates';
import { Icon } from '../../core/icons';
import { accounts, balanceFromFile, guess, importedOn, importsDone, mainAccount, planImport, remember, runImport, setBalance, shopKey, shopOf } from './data';
import { columnsWork, readLines, readStatement, readText, type Columns, type Statement } from './csv';
import { Amount, CategorySelect, MoneyField } from './parts';
import { money, type Pence } from './money';

const MAX = 20 * 1024 * 1024;
const COLUMN_NAMES: [keyof Columns, string][] = [['date', 'Date'], ['name', 'Shop or person'], ['amount', 'Amount'], ['paidOut', 'Money out'], ['paidIn', 'Money in'], ['category', 'Category'], ['balance', 'Balance']];

export const ImportDialog = ({ close }: { close: () => void }) => {
  const [file, setFile] = useState<{ name: string; s: Statement } | null>(null);
  const [account, setAccount] = useState(mainAccount()?.id ?? 'new');
  const [newName, setNewName] = useState('');
  const [balance, setBal] = useState<Pence | null>(null);
  const [flip, setFlip] = useState(false);
  const [bringBack, setBringBack] = useState(false);
  const [useBalance, setUseBalance] = useState(true);
  const [picks, setPicks] = useState<Record<string, string>>({});
  const [over, setOver] = useState(false);
  const acc = accounts.get(account);
  const read = useMemo(() => (file && columnsWork(file.s.columns) ? readLines(file.s, flip) : null), [file, flip]);
  const plan = useMemo(() => (read ? planImport(read.lines, account) : null), [read, account]);
  const days = read?.lines.map(l => l.day).sort() ?? [];
  const fromFile = read && acc ? balanceFromFile(read.lines, acc) : null;

  const open = (f?: File | null) => void attempt(async () => {
    if (!f) return;
    if (/\.(pdf|xlsx?|ofx|qif)$/i.test(f.name)) throw new Error('That is not a CSV file. In your bank app, choose CSV when you export.');
    if (f.size > MAX) throw new Error('That file is too big to be a statement.');
    const s = readStatement(readText(await f.arrayBuffer()));
    if (!s.rows.length) throw new Error('There are no payments in that file.');
    setFile({ name: f.name, s });
    setNewName(s.bank ?? f.name.replace(/\.[^.]+$/, '').slice(0, 30));
    setPicks({});
  });
  const setColumn = (k: keyof Columns, i: number) => file && setFile({ ...file, s: { ...file.s, columns: { ...file.s.columns, [k]: i, ...(k === 'amount' && i >= 0 ? { paidOut: -1, paidIn: -1 } : {}), ...((k === 'paidOut' || k === 'paidIn') && i >= 0 ? { amount: -1 } : {}) } } });

  // Shops with no category of their own are worth asking about, the most frequent first.
  const unsure = useMemo(() => {
    const m = new Map<string, { key: string; name: string; count: number; total: Pence }>();
    for (const { line } of plan?.fresh ?? []) {
      const key = shopKey(line.name);
      if (shopOf(key)?.category || /\bpot\b/i.test(line.type) || guess({ ...line, bankCategory: line.bankCategory || line.type }) !== 'general') continue;
      const o = m.get(key) ?? { key, name: line.name, count: 0, total: 0 };
      m.set(key, { ...o, count: o.count + 1, total: o.total + line.amount });
    }
    return [...m.values()].sort((a, b) => b.count - a.count || a.total - b.total).slice(0, 12);
  }, [plan]);

  const go = () => {
    if (!plan || !read) return;
    const id = acc ? account : accounts.add({ name: newName.trim() || 'Current account', type: 'everyday', balance: 0, balanceDay: addDays(days[0], -1) }).id;
    // A new account changes the ids of lines without a bank id, so its plan is worked out again.
    const final = acc ? plan : planImport(read.lines, id);
    for (const [key, category] of Object.entries(picks)) remember(key, unsure.find(u => u.key === key)?.name ?? key, category);
    const ids = runImport(final, id, bringBack);
    const printed = balanceFromFile(read.lines, accounts.get(id)!);
    if (printed && useBalance) setBalance(id, printed.balance, printed.day);
    else if (balance !== null) setBalance(id, balance);
    close();
    toast(ids.length ? `${ids.length} payments added` : 'Nothing new to add', ids.length ? { label: 'Undo', run: () => remove(...ids) } : undefined);
  };
  const removeImport = async (b: ReturnType<typeof importsDone>[number]) => {
    if (await confirmBox({ title: `Delete the ${b.count} payments from this file?`, body: 'They stay in recently deleted for 30 days.', yes: 'Delete', danger: true })) remove(...b.ids);
  };
  const past = importsDone();
  return (
    <Dialog title="Import a bank statement" onClose={close} wide>
      {!file ? (
        <>
          <label class={`drop ${over ? 'over' : ''}`} onDragOver={e => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)} onDrop={e => { e.preventDefault(); setOver(false); open(e.dataTransfer?.files[0]); }}>
            <Icon of="save" size={28} /><b>Choose a CSV file</b><span class="muted">or drop it here</span>
            <input type="file" accept=".csv,.txt,text/csv" onChange={e => open(e.currentTarget.files?.[0])} />
          </label>
          <p class="muted">In Monzo, open your account's statement or export page, pick the dates, and choose CSV. Other banks' CSV files work too. Files can overlap: a payment is never added twice.</p>
          {past.length > 0 && <details class="done-list"><summary>Files already imported ({past.length})</summary><ul class="lines">{past.slice(0, 12).map(b => <li class="line" key={b.batch}><span class="grow">{b.count} payments, {fmtShort(b.from)} to {fmtFull(b.to)}<small class="block">Added {fmtFull(importedOn(b.batch))}</small></span><button type="button" class="link shrink" onClick={() => void removeImport(b)}>Delete</button></li>)}</ul></details>}
        </>
      ) : (
        <form onSubmit={e => { e.preventDefault(); go(); }}>
          <p><b>{file.name}</b>{file.s.bank && <span class="muted"> · {file.s.bank} statement</span>} <button type="button" class="link" onClick={() => setFile(null)}>Choose another</button></p>
          <details class="done-list" open={!read || undefined}><summary>{read ? 'Columns' : 'Tell me what each column holds'}</summary>
            <div class="row">{COLUMN_NAMES.map(([k, name]) => <Field key={k} label={name}><select value={file.s.columns[k]} onChange={e => setColumn(k, +e.currentTarget.value)}><option value={-1}>Not in this file</option>{[...Array(Math.max(...[file.s.header ?? [], ...file.s.rows.slice(0, 20)].map(r => r.length))).keys()].map(i => <option key={i} value={i}>{file.s.header?.[i] || `Column ${i + 1}`}{file.s.rows[0]?.[i] ? `: ${file.s.rows[0][i].slice(0, 18)}` : ''}</option>)}</select></Field>)}</div>
            <Toggle label="Money in and out are the wrong way round" hint="Some credit card files list spending as a plus." on={flip} set={setFlip} />
          </details>
          {plan && read && (
            <>
              <div class="stats">
                <div class="stat"><span>New payments</span><b>{plan.fresh.length}</b>{days.length > 0 && <small>{fmtShort(days[0])} to {fmtFull(days.at(-1)!)}</small>}</div>
                <div class="stat"><span>Already here</span><b>{plan.have}</b><small>left as they are</small></div>
                {read.skipped > 0 && <div class="stat"><span>Could not be read</span><b>{read.skipped}</b><small>{read.skipped === 1 ? 'row' : 'rows'} with no date or amount</small></div>}
              </div>
              {plan.fresh.some(f => f.replaces) && <p class="notice">{plan.fresh.filter(f => f.replaces).length} of these match payments you typed in, and will take their place.</p>}
              {plan.deleted.length > 0 && <Toggle label={`Bring back ${plan.deleted.length} that you deleted before`} on={bringBack} set={setBringBack} />}
              <div class="row">
                <Field label="Account"><select value={account} onChange={e => setAccount(e.currentTarget.value)}>{accounts.all.map(a => <option key={a.id} value={a.id}>{a.data.name}</option>)}<option value="new">New account</option></select></Field>
                {!acc && <Field label="Account name"><input required value={newName} onInput={e => setNewName(e.currentTarget.value)} /></Field>}
                {file.s.columns.balance < 0 && <MoneyField label={acc ? 'Balance right now (optional)' : 'Balance right now'} required={!acc} value={balance} set={setBal} hint="This file does not include it. Your bank app shows it." />}
              </div>
              {fromFile && <Toggle label={`Set the balance to ${money(fromFile.balance)}`} hint={`From the file, on ${fmtFull(fromFile.day)}.`} on={useBalance} set={setUseBalance} />}
              <ul class="lines preview">{read.lines.slice(0, 3).map((l, i) => <li class="line" key={i}><span class="grow">{l.name}<small class="block">{fmtFull(l.day)}</small></span><Amount p={l.amount} /></li>)}</ul>
              {unsure.length > 0 && (
                <fieldset><legend>What are these? Each answer is remembered for that shop.</legend>
                  {unsure.map(u => <div class="sort-shop" key={u.key}><span>{u.name}<small class="block">{u.count === 1 ? 'Once' : `${u.count} times`}, {money(Math.abs(u.total))}</small></span><CategorySelect label={`Category for ${u.name}`} value={picks[u.key] ?? 'general'} set={c => setPicks({ ...picks, [u.key]: c })} /></div>)}
                </fieldset>
              )}
            </>
          )}
          <footer><button type="button" class="btn" onClick={close}>Cancel</button><button class="btn primary" disabled={!plan || (!plan.fresh.length && !(bringBack && plan.deleted.length) && !fromFile && balance === null)}>Import</button></footer>
        </form>
      )}
    </Dialog>
  );
};
