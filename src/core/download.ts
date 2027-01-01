/** Saves text or a Blob as a file. Inside a claude.ai preview the page has to ask its host to do it. */
export const saveFile = async (name: string, text: string | Blob, type = 'text/plain'): Promise<void> => {
  const host = (window as any).claude;
  if (host?.use) {
    const d = await host.use('downloads');
    if (!d) throw new Error('Downloads are not available in this preview.');
    await d.save({ filename: name, data: new Blob([text], { type }) });
    return;
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type }));
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
};
/** Quotes every cell, and stops a spreadsheet from running a cell as a formula. */
export const toCsv = (rows: (string | number | null | undefined)[][]) =>
  rows.map(r => r.map(c => {
    const s = typeof c === 'string' && /^[=+\-@\t\r]/.test(c) ? `'${c}` : String(c ?? '');
    return `"${s.replaceAll('"', '""')}"`;
  }).join(',')).join('\r\n');
