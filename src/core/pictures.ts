/** The person's own choice of picture for a card or a page heading. Without one, the card keeps the photo it came with. */
import { signal } from '@preact/signals';
import { useEffect, useState } from 'preact/hooks';
import { addFile, files, readFile } from './files';
import { photo } from './looks';
import { collection, put, restore } from './store';

/** Empty means "as it came". */
interface Picture { photo?: string; file?: string; off?: boolean }
const KIND = 'card-picture';
const pictures = collection<Picture>(KIND);
const idOf = (key: string) => `picture:${key}`;
export const pictureOf = (key: string): Picture => { void pictures.all; return pictures.get(idOf(key))?.data ?? {}; };

/** The address of the picture to show, or nothing. */
export const usePicture = (key: string, original?: string): string | undefined => {
  const p = pictureOf(key);
  const [own, setOwn] = useState<{ file: string; url: string } | null>(null);
  useEffect(() => {
    if (!p.file) return;
    const file = p.file;
    let url = '', gone = false;
    void readFile(file).then(b => { if (b && !gone) setOwn({ file, url: (url = URL.createObjectURL(b)) }); }).catch(() => {});
    return () => { gone = true; if (url) URL.revokeObjectURL(url); };
  }, [p.file]);
  if (p.off) return undefined;
  if (p.file) return own?.file === p.file ? own.url : undefined;
  return photo(p.photo ?? original ?? '');
};

/** Saves the choice and returns the way back. A replaced upload goes to recently deleted. */
export const setPicture = (key: string, next: Picture): (() => void) => {
  const old = pictureOf(key);
  put(KIND, idOf(key), next);
  if (old.file && old.file !== next.file) files.remove(old.file);
  return () => {
    put(KIND, idOf(key), old);
    if (old.file) restore(old.file);
    if (next.file && next.file !== old.file) files.remove(next.file);
  };
};

const WIDEST = 1600;
/** Keeps an upload as a picture no bigger than a card can show. */
export const addPicture = async (f: File, widest = WIDEST): Promise<string> => {
  const img = await createImageBitmap(f).catch(() => { throw new Error('That file could not be opened as a picture.'); });
  const k = Math.min(1, widest / Math.max(img.width, img.height));
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(img.width * k));
  c.height = Math.max(1, Math.round(img.height * k));
  c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height);
  img.close();
  const small = await new Promise<Blob | null>(done => c.toBlob(done, 'image/webp', 0.85));
  return addFile(small ? new File([small], f.name, { type: small.type }) : f);
};

/** The card whose picture is being chosen. */
export const choosing = signal<{ key: string; original?: string } | null>(null);
