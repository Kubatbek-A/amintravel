/**
 * Puts a text that is still being made into the clipboard (stage 10, part 58: «Скопировать
 * шаблон» — the text comes from the server, after the click). A browser that knows `ClipboardItem`
 * takes the promise at once, within the click, so Safari on a phone lets it in; another awaits the
 * text and writes it; without the clipboard of the browser — the old way, a selected field.
 */
export async function copyText(text: Promise<string>): Promise<void> {
  const clipboard = globalThis.navigator?.clipboard;
  if (
    clipboard !== undefined &&
    typeof globalThis.ClipboardItem === 'function' &&
    'write' in clipboard
  ) {
    const blob = text.then((value) => new Blob([value], { type: 'text/plain' }));
    try {
      await clipboard.write([new ClipboardItem({ 'text/plain': blob })]);
      return;
    } catch {
      // The text failed — that error is thrown here; the clipboard refused the promise (some
      // browsers do) — the other ways below.
      await text;
    }
  }
  const value = await text;
  if (clipboard !== undefined && typeof clipboard.writeText === 'function') {
    try {
      await clipboard.writeText(value);
      return;
    } catch {
      // Not allowed (an old browser, no focus): the selected field below.
    }
  }
  const field = document.createElement('textarea');
  field.value = value;
  field.setAttribute('readonly', '');
  field.style.position = 'fixed';
  field.style.opacity = '0';
  document.body.append(field);
  field.select();
  const done = document.execCommand('copy');
  field.remove();
  if (!done) throw new Error('The clipboard is not available');
}
