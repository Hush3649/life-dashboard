import { useEffect, useRef, useState } from 'preact/hooks';
import { clearFocus, route } from './nav';

/**
 * For pages that are a list. Mark each row with id={`rec-${id}`} and class "flash" when `flash === id`.
 * `arrive` runs first when someone comes from search or the inbox: switch to the view that holds the
 * record, and return the row to show (or null to show nothing).
 */
export const useJump = (arrive: (id: string) => string | null) => {
  const [flash, setFlash] = useState('');
  const timer = useRef(0);
  const jump = (id: string) => {
    setFlash(id);
    clearTimeout(timer.current);
    setTimeout(() => document.getElementById(`rec-${id}`)?.scrollIntoView({ block: 'center' }), 30);
    timer.current = window.setTimeout(() => setFlash(''), 1800);
  };
  const focus = route.value.focus;
  useEffect(() => {
    if (!focus) return;
    clearFocus();
    const id = arrive(focus);
    if (id) jump(id);
  }, [focus]);
  return { flash, jump };
};
