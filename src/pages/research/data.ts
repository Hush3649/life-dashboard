import { effect } from '@preact/signals';
import { collection, getRec, newId, purge, recordsOf, remove, restore, revision, trash, type Rec } from '../../core/store';
import { byOrder, nextOrder, type Ordered } from '../../core/order';
import { emit } from '../../core/bus';
import { addFile } from '../../core/files';
import type { MapNode, Size } from './layout';

export type Tint = 'amber' | 'accent' | 'green' | 'plain';
export const TINTS: { value: Tint; label: string }[] = [
  { value: 'amber', label: 'Amber' }, { value: 'accent', label: 'Your accent colour' }, { value: 'green', label: 'Green' }, { value: 'plain', label: 'Plain' },
];
export type BlockType = 'text' | 'check' | 'sticky' | 'image' | 'table' | 'links' | 'map';
export interface Item { id: string; text: string; done: boolean }
export interface Link { id: string; title: string; url: string }
export interface Project { name: string; view: 'grid' | 'canvas' }
/** One record per block, so edits to different blocks on different devices never clash. */
export interface Block extends Ordered {
  project: string;
  type: BlockType;
  title: string;
  /** Takes two columns in the grid. */
  wide: boolean;
  /** Place on the canvas. Null until the canvas is first opened, when it gets a free spot. */
  x: number | null;
  y: number | null;
  w: number;
  /** Least height on the canvas. Null fits the content. */
  h: number | null;
  z: number;
  text?: string;
  tint?: Tint;
  items?: Item[];
  file?: string;
  /** Picture width divided by height. */
  ratio?: number;
  rows?: string[][];
  links?: Link[];
  nodes?: MapNode[];
}
export const TYPES: { type: BlockType; label: string; w: number }[] = [
  { type: 'text', label: 'Text', w: 320 }, { type: 'check', label: 'Checklist', w: 304 }, { type: 'sticky', label: 'Sticky note', w: 224 },
  { type: 'image', label: 'Image', w: 320 }, { type: 'table', label: 'Table', w: 440 }, { type: 'links', label: 'Links', w: 320 }, { type: 'map', label: 'Mind map', w: 440 },
];
export const typeInfo = (t: BlockType) => TYPES.find(x => x.type === t) ?? TYPES[0];

export const projects = collection<Project>('research-project');
export const blocks = collection<Block>('research-block');
export const blocksOf = (project: string) => blocks.all.filter(b => b.data.project === project).sort(byOrder);
export const editedAt = (p: Rec<Project>, list: readonly Rec<Block>[]) => list.reduce((m, b) => Math.max(m, b.updatedAt), p.updatedAt);

export const addProject = (name: string) => {
  const r = projects.add({ name: name.trim() || 'New project', view: 'grid' });
  emit('activity', { type: 'research.project', label: r.data.name });
  return r;
};
const starter = (type: BlockType): Partial<Block> => ({
  text: { text: '' },
  check: { items: [] },
  sticky: { text: '', tint: 'amber' as const },
  image: {},
  table: { rows: [['', '', ''], ['', '', ''], ['', '', '']] },
  links: { links: [] },
  map: { nodes: [{ id: newId(), parent: null, text: 'Main idea' }] },
}[type]);
export const addBlock = (project: string, type: BlockType, more: Partial<Block> = {}) => {
  const list = blocksOf(project);
  const r = blocks.add({
    project, type, title: '', wide: type === 'map' || type === 'table', order: nextOrder(list), x: null, y: null, w: typeInfo(type).w, h: null,
    z: topZ(project) + 1, ...starter(type), ...more,
  });
  emit('activity', { type: 'research.block', label: typeInfo(type).label });
  return r;
};
export const topZ = (project: string) => blocksOf(project).reduce((m, b) => Math.max(m, b.data.z), 0);
/** Changes a block from its newest copy, so two quick edits never undo each other. */
export const editBlock = (id: string, change: (d: Block) => Partial<Block>) => {
  const r = blocks.get(id);
  if (r) blocks.patch(id, change(r.data));
};
export const setItem = (block: string, item: string, done: boolean) => {
  editBlock(block, d => ({ items: d.items?.map(i => (i.id === item ? { ...i, done } : i)) }));
  if (done) emit('activity', { type: 'research.step' });
};
/** A picture goes to recently deleted with its block, unless another block still shows it. */
const loneFiles = (id: string) => {
  const file = blocks.get(id)?.data.file;
  return file && !blocks.all.some(b => b.id !== id && b.data.file === file) ? [file] : [];
};
export const removeBlock = (id: string) => remove(id, ...loneFiles(id));

/** Pictures this big are made smaller before they are stored: free storage is limited. */
const MAX_SIDE = 2560;
export const loadImage = async (b: Blob) => {
  const url = URL.createObjectURL(b);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    return img;
  } finally { URL.revokeObjectURL(url); }
};
export const addPicture = async (project: string, f: File, more: Partial<Block> = {}) => {
  const img = await loadImage(f).catch(() => { throw new Error(`${f.name || 'That file'} is not a picture this browser can show. Try a JPG or PNG.`); });
  const w = img.naturalWidth || 300, h = img.naturalHeight || 300;
  const scale = Math.min(1, MAX_SIDE / Math.max(w, h));
  let file = f;
  if ((scale < 1 || f.size > 2e6) && !/gif|svg/.test(f.type)) {
    const c = document.createElement('canvas');
    c.width = Math.round(w * scale);
    c.height = Math.round(h * scale);
    c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height);
    const small = await new Promise<Blob | null>(ok => c.toBlob(ok, 'image/webp', 0.88));
    if (small && small.size < f.size) file = new File([small], f.name.replace(/\.\w+$/, '') + '.webp', { type: small.type });
  }
  return addBlock(project, 'image', { file: await addFile(file), ratio: w / h, ...more });
};

export const estimate = (d: Block): Size => ({
  w: d.w,
  h: d.h ?? (d.type === 'image' ? d.w / (d.ratio ?? 1) + 48 : d.type === 'map' ? 288 : d.type === 'table' ? 60 + 40 * (d.rows?.length ?? 3) : d.type === 'check' ? 110 + 36 * (d.items?.length ?? 0) : 170),
});

/**
 * Keeps blocks, projects and pictures in step, however the change arrived (here, sync, or recently deleted):
 * a project deleted forever takes its blocks with it, and a restored picture block gets its picture back.
 */
effect(() => {
  revision.value;
  queueMicrotask(() => {
    const live = recordsOf<Block>('research-block');
    const lost = live.filter(b => getRec(b.data.project)?.purged);
    if (lost.length) {
      const gone = new Set(lost.map(b => b.id));
      const used = new Set(live.filter(b => !gone.has(b.id)).map(b => b.data.file));
      const pictures = lost.flatMap(b => (b.data.file && !used.has(b.data.file) && getRec(b.data.file) ? [b.data.file] : []));
      purge(...gone, ...new Set(pictures));
      return;
    }
    const wanted = new Set(live.map(b => b.data.file).filter(Boolean));
    const back = wanted.size ? trash.peek().filter(r => r.kind === 'file' && wanted.has(r.id)).map(r => r.id) : [];
    if (back.length) restore(...back);
  });
});
