/** For tests about what a page sends to Home or how its own pages work: every card on one board, every question at once, and every page in the sidebar. */
export const oneBoard = async page => {
  await page.evaluate(() => new Promise((ok, no) => {
    const o = indexedDB.open('life-dashboard'); o.onerror = no;
    o.onsuccess = () => {
      const db = o.result, tx = db.transaction([...db.objectStoreNames], 'readwrite'), n = Date.now();
      for (const [key, value] of [['homeTabbed', false], ['homeParts', true], ['sidebarShape', 'long']]) tx.objectStore('records').put({ id: `setting:${key}`, kind: 'setting', data: { value }, createdAt: n, updatedAt: n, deletedAt: null, dirty: 1 });
      tx.oncomplete = () => { db.close(); ok(); }; tx.onerror = no;
    };
  }));
  await page.reload();
};
