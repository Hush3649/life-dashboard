import { render } from 'preact';
import { register, type PageDef } from './core/registry';
import { loadStore } from './core/store';
import { startNav } from './core/nav';
import { startTheme } from './core/theme';
import { startSync } from './core/sync';
import { tick } from './core/dates';
import { App } from './shell/App';
import { startSearchKeys } from './shell/Search';
import { startCapture } from './capture/state';
import { startOrb } from './orb/data';
import './styles/theme.css';
import './styles/base.css';
import './styles/pages.css';

// Any folder in pages/ with an index.tsx becomes a page.
for (const m of Object.values(import.meta.glob<{ default: PageDef }>('./pages/*/index.tsx', { eager: true }))) register(m.default);

const start = async () => {
  await loadStore();
  startTheme();
  startNav();
  startSearchKeys();
  startCapture();
  startOrb();
  await startSync().catch(() => {});
  render(<App />, document.getElementById('app')!);
  setInterval(tick, 30_000);
  document.addEventListener('visibilitychange', tick);
  void navigator.storage?.persist?.().catch(() => {});
  if (import.meta.env.PROD && import.meta.env.MODE !== 'preview' && 'serviceWorker' in navigator) void navigator.serviceWorker.register('./sw.js');
};
void start();
