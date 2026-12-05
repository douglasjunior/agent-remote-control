/**
 * Copies `text` to the clipboard and tells whether it worked. `navigator.clipboard` exists only in secure contexts, and
 * the web app is also opened over plain HTTP at a local network address, so the fallback selects the text in an
 * off-screen textarea and runs `execCommand('copy')`. The textarea goes inside the `anchor`'s dialog, if any, because
 * a modal dialog pulls focus back from anything outside it.
 */
export async function copyText(text: string, anchor?: Element | null): Promise<boolean> {
  // eslint-disable-next-line no-restricted-properties -- the one place that owns the clipboard
  const clipboard = navigator.clipboard as Clipboard | undefined;
  if (window.isSecureContext && clipboard) {
    try {
      await clipboard.writeText(text);
      return true;
    } catch {
      return copyBySelection(text, anchor?.closest('[role="dialog"]') ?? document.body);
    }
  }
  return copyBySelection(text, anchor?.closest('[role="dialog"]') ?? document.body);
}

function copyBySelection(text: string, container: Element): boolean {
  const previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
  const selection = document.getSelection();
  const previousRange = selection && selection.rangeCount > 0 ? selection.getRangeAt(0) : null;
  const field = document.createElement('textarea');
  field.value = text;
  field.readOnly = false;
  field.inputMode = 'none';
  field.tabIndex = -1;
  field.style.cssText = 'position:fixed;top:0;left:-9999px;opacity:0;font-size:16px;';
  container.appendChild(field);
  try {
    field.focus();
    field.select();
    field.setSelectionRange(0, field.value.length);
    return document.execCommand('copy');
  } catch {
    return false;
  } finally {
    field.remove();
    if (previousRange && selection) {
      selection.removeAllRanges();
      selection.addRange(previousRange);
    }
    previousFocus?.focus();
  }
}
