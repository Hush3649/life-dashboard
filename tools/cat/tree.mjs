// Draws the cat tree on the television. node tools/cat/tree.mjs src/art/cat-tree.png
import { B } from './pixels.mjs';
const OUT = '#080a14', W = 72, H = 72, b = new B(W, H);
const WOOD = ['#8a6a52', '#a98566', '#5f4738'], ROPE = ['#c9ab7c', '#a5875b'], SOFT = ['#5d6c9c', '#8394c4', '#414d75'];
const post = (x, top, bottom) => { for (let y = top; y < bottom; y++) { b.rect(x, y, 5, 1, ROPE[y % 3 ? 0 : 1]); b.set(x + 4, y, ROPE[1]); } };
const shelf = (x, y, w) => { b.rect(x, y, w, 2, SOFT[1]); b.rect(x, y + 2, w, 3, SOFT[0]); b.rect(x, y + 5, w, 1, SOFT[2]); };
b.rect(4, 67, 64, 2, WOOD[1]); b.rect(4, 69, 64, 3, WOOD[0]); b.rect(4, 71, 64, 1, WOOD[2]);
post(50, 30, 67); post(20, 52, 67);
shelf(30, 26, 40); // the high bed: its top is 46 pixels above the floor
shelf(6, 48, 32);
// a ball on a string
b.line(36, 32, 36, 41, '#8f98ad'); b.ell(36, 43, 2.4, 2.4, '#d9566a', { l: '#f0808c', d: '#a83a4c' });
b.outline(OUT).png(process.argv[2]);
