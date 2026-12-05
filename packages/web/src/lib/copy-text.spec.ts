import { stubClipboard } from '../test/clipboard.js';

import { copyText } from './copy-text.js';


describe('copyText', () => {
  it('should write through the clipboard in a secure context', async () => {
    const writeText = rs.fn(async () => undefined);
    stubClipboard({ secure: true, writeText });

    await expect(copyText('hello')).resolves.toBe(true);
    expect(writeText).toHaveBeenCalledWith('hello');
  });

  it('should fall back to selection copy when the clipboard refuses the text in a secure context', async () => {
    const execCommand = rs.fn(() => true);
    stubClipboard({
      secure: true,
      writeText: rs.fn(async () => {
        throw new Error('denied');
      }),
      execCommand,
    });

    await expect(copyText('hello')).resolves.toBe(true);
    expect(execCommand).toHaveBeenCalledWith('copy');
  });

  it('should report false when both the clipboard and the selection fallback fail', async () => {
    stubClipboard({
      secure: true,
      writeText: rs.fn(async () => {
        throw new Error('denied');
      }),
      execCommand: () => false,
    });

    await expect(copyText('hello')).resolves.toBe(false);
  });

  it('should select the text in a non-readonly, 16px, focusable temporary textarea with inputMode none and without aria-hidden', async () => {
    let copied: string | undefined;
    let inBody: boolean | undefined;
    let readOnly: boolean | undefined;
    let inputMode: string | undefined;
    let fontSize: string | undefined;
    let tabIndex: number | undefined;
    let ariaHidden: string | null | undefined;
    stubClipboard({
      secure: false,
      execCommand: (command) => {
        const field = document.activeElement as HTMLTextAreaElement;
        copied = command === 'copy' ? field.value.slice(field.selectionStart, field.selectionEnd) : undefined;
        inBody = field.parentElement === document.body;
        readOnly = field.readOnly;
        inputMode = field.inputMode;
        fontSize = field.style.fontSize;
        tabIndex = field.tabIndex;
        ariaHidden = field.getAttribute('aria-hidden');
        return true;
      },
    });
    const button = document.createElement('button');
    document.body.append(button);
    button.focus();

    await expect(copyText('http link')).resolves.toBe(true);

    expect(copied).toBe('http link');
    expect(inBody).toBe(true);
    expect(readOnly).toBe(false);
    expect(inputMode).toBe('none');
    expect(fontSize).toBe('16px');
    expect(tabIndex).toBe(-1);
    expect(ariaHidden).toBeNull();
    expect(document.querySelector('textarea')).toBeNull();
    expect(document.activeElement).toBe(button);
    button.remove();
  });

  it('should keep the selection the user had', async () => {
    stubClipboard({ secure: false, execCommand: () => true });
    const paragraph = document.createElement('p');
    paragraph.textContent = 'selected words';
    document.body.append(paragraph);
    const range = document.createRange();
    range.selectNodeContents(paragraph);
    document.getSelection()!.removeAllRanges();
    document.getSelection()!.addRange(range);

    await copyText('x');

    expect(document.getSelection()!.toString()).toBe('selected words');
    paragraph.remove();
  });

  it('should place the textarea inside the dialog of the anchor so its focus trap keeps it', async () => {
    let parent: Element | null = null;
    stubClipboard({
      secure: false,
      execCommand: () => {
        parent = document.activeElement!.parentElement;
        return true;
      },
    });
    const dialog = document.createElement('div');
    dialog.setAttribute('role', 'dialog');
    const button = document.createElement('button');
    dialog.append(button);
    document.body.append(dialog);

    await expect(copyText('x', button)).resolves.toBe(true);

    expect(parent).toBe(dialog);
    dialog.remove();
  });

  it('should report a copy command that fails or throws', async () => {
    stubClipboard({ secure: false, execCommand: () => false });
    await expect(copyText('x')).resolves.toBe(false);

    stubClipboard({
      secure: false, execCommand: () => {
        throw new Error('unsupported');
      },
    });
    await expect(copyText('x')).resolves.toBe(false);
    expect(document.querySelector('textarea')).toBeNull();
  });
});
