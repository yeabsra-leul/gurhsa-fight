/**
 * Copy `text`, also on a phone over plain http, where navigator.clipboard does not exist.
 *
 * In that case the text is put in a box inside `host`, selected, and copied with execCommand. The box stays
 * on screen either way, so the person can copy it by hand if the command did nothing. Call this straight
 * from a click or tap: browsers only allow copying from one.
 *
 * Returns true if the browser reported that it copied.
 */
export async function copyText(text: string, host: HTMLElement): Promise<boolean> {
  const old = host.querySelector<HTMLTextAreaElement>('textarea[data-copy]');
  if (navigator.clipboard) {
    try {
      await navigator.clipboard.writeText(text);
      old?.remove();
      return true;
    } catch {
      // refused: fall through to the box
    }
  }
  const box = old ?? host.appendChild(document.createElement('textarea'));
  box.dataset.copy = '';
  box.readOnly = true; // no keyboard popping up on a phone
  box.value = text;
  box.rows = 6;
  box.setAttribute('aria-label', 'Text to copy');
  // 16px stops iOS zooming in; the game's stylesheet turns selection and touch scrolling off, so turn them back on.
  box.style.cssText = 'display:block;width:100%;margin:8px 0;font:16px/1.4 monospace;user-select:text;-webkit-user-select:text;-webkit-touch-callout:default;touch-action:auto';
  box.focus();
  box.select();
  box.setSelectionRange(0, text.length); // iOS ignores select() alone
  try {
    return document.execCommand('copy');
  } catch {
    return false;
  }
}
