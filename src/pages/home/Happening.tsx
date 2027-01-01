/** One quiet line under the greeting when something is in the calendar today. */
import { now, today } from '../../core/dates';
import { getPage } from '../../core/registry';
import { go } from '../../core/nav';
import { setSetting, setting } from '../../core/settings';
import { Icon } from '../../core/icons';
import { openMenu, toast } from '../../core/ui';
import { happenings } from './happening';

const MOST = 3;
export const TodayLine = () => {
  const t = today.value, d = new Date(now.value), seen = setting('homeEventsSeen');
  if (!setting('homeEvents')) return null;
  const list = happenings(getPage('calendar')?.dates?.(t, t) ?? [], t, d.getHours() * 60 + d.getMinutes()).filter(h => seen.day !== t || !seen.ids.includes(h.id));
  if (!list.length) return null;
  const close = () => {
    setSetting('homeEventsSeen', { day: t, ids: [...(seen.day === t ? seen.ids : []), ...list.map(h => h.id)] });
    toast('Put away for today', { label: 'Undo', run: () => setSetting('homeEventsSeen', seen) });
  };
  const off = () => { setSetting('homeEvents', false); toast('Home will not say what is on. Add cards brings it back.', { label: 'Undo', run: () => setSetting('homeEvents', true) }); };
  const soon = list[0].left !== null && list[0].left <= 60;
  return (
    <section class={`today-line ${soon ? 'soon' : ''}`} aria-label="In your calendar today" onContextMenu={e => openMenu(e, [
      { label: 'Open the calendar', icon: 'calendar', run: () => go('calendar') },
      { label: 'Put away for today', icon: 'check', run: close },
      { label: 'Stop showing this', icon: 'close', line: true, run: off },
    ], 'In your calendar today')}>
      <Icon of="calendar" size={18} />
      <p>{list.slice(0, MOST).map((h, i) => <span key={h.id}><button type="button" onClick={() => (h.item.open ? h.item.open() : go('calendar', h.item.id))}>{h.title}</button> {i || h.left !== null ? '' : 'is on '}{h.when}</span>)}{list.length > MOST && <span><button type="button" onClick={() => go('calendar')}>{list.length - MOST} more</button></span>}</p>
      <button type="button" class="icon-btn" aria-label="Put away for today" title="Put away for today" onClick={close}><Icon of="close" size={16} /></button>
    </section>
  );
};
