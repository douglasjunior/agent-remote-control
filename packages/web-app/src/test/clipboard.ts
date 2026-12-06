import { afterEach } from '@rstest/core';


type ClipboardStub = {
  /** `window.isSecureContext`; false stands for the app opened over plain HTTP at a local network address. */
  readonly secure: boolean;
  /** The clipboard's `writeText`; undefined leaves `navigator.clipboard` undefined, as outside a secure context. */
  readonly writeText?: (text: string) => Promise<void>;
  /** Replaces `document.execCommand`. */
  readonly execCommand?: (command: string) => boolean;
};

const restores: (() => void)[] = [];

function define(target: object, key: string, value: unknown) {
  const original = Object.getOwnPropertyDescriptor(target, key);
  Object.defineProperty(target, key, { value, configurable: true, writable: true });
  restores.push(() => {
    if (original) {
      Object.defineProperty(target, key, original);
    } else {
      Reflect.deleteProperty(target, key);
    }
  });
}

export function stubClipboard({ secure, writeText, execCommand }: ClipboardStub) {
  define(window, 'isSecureContext', secure);
  define(navigator, 'clipboard', writeText ? { writeText } : undefined);
  define(document, 'execCommand', execCommand ?? (() => false));
}

afterEach(() => {
  restores.splice(0).reverse().forEach(restore => restore());
});
