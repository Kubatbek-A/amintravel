/** What a key press in the field of a reply carries, as React gives it. */
export interface ComposerKey {
  key: string;
  shiftKey: boolean;
  altKey: boolean;
  ctrlKey: boolean;
  metaKey: boolean;
  /** 229: a key an input method (IME) takes for itself, in browsers that do not set isComposing. */
  keyCode: number;
  nativeEvent: { isComposing?: boolean };
}

/**
 * Whether a key press sends the reply, as in a messenger (the owner's wish, 2026-10-12): Enter
 * sends; Shift+Enter is a new line (so are Alt, Ctrl and Cmd with Enter: the field never sends on
 * a key a person did not mean for it); an Enter that ends a word an input method is composing
 * (Chinese, Japanese, a phone's suggestions) never sends.
 */
export function sendsOnEnter(event: ComposerKey): boolean {
  if (event.key !== 'Enter') return false;
  if (event.shiftKey || event.altKey || event.ctrlKey || event.metaKey) return false;
  return event.nativeEvent.isComposing !== true && event.keyCode !== 229;
}
