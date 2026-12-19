/** What replaces a stored value wherever an output shows it. */
export const MASK = '•••';

/** The shortest trimmed text, in UTF-16 code units, that is masked: shorter ones (`1`, `on`, `true`) would corrupt logs. */
const MASKED_LENGTH_OVER = 4;

/** Hides the stored values of a project in the text of its previews' output, wherever they appear in a line. */
export class OutputMasker {
  private hidden: readonly string[] = [];

  /**
   * Takes the values to hide. A value, or each line of a multi-line value, is trimmed and, when it is long enough, is
   * what gets masked. Tells whether the texts to mask changed.
   */
  replace(values: Iterable<string>): boolean {
    const texts = new Set<string>();
    for (const value of values) {
      for (const line of value.split('\n')) {
        const text = line.trim();
        if (text.length > MASKED_LENGTH_OVER) {
          texts.add(text);
        }
      }
    }
    const hidden = [...texts].sort((a, b) => b.length - a.length || (a < b ? -1 : 1));
    const changed = hidden.length !== this.hidden.length || hidden.some((text, index) => text !== this.hidden[index]);
    this.hidden = hidden;
    return changed;
  }

  /** `line` with every hidden text replaced, the longest first, so a value inside another one never leaves a part of it. */
  mask(line: string): string {
    return this.hidden.reduce((masked, text) => masked.includes(text) ? masked.split(text).join(MASK) : masked, line);
  }
}
