import { signal } from '@preact/signals';
/** One of a page's `quickAdd` choices, waiting for its words. Shown as a small box over the page. */
export const adding = signal<{ label: string; run: (text: string) => void } | null>(null);
