/** What a reader of a preview's output hears: everything a log holds (`reset`), or the lines it added. */
export type PreviewOutputChange =
  | { readonly kind: 'reset'; readonly lines: readonly string[]; readonly cut: boolean }
  | { readonly kind: 'append'; readonly lines: readonly string[] };
