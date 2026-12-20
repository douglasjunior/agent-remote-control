import { MASK, OutputMasker } from './output-masker.js';


function maskerOf(...values: string[]): OutputMasker {
  const masker = new OutputMasker();
  masker.replace(values);
  return masker;
}

describe('OutputMasker', () => {
  it('should mask a value of more than 4 characters wherever it appears in a line', () => {
    expect(maskerOf('s3cret-value').mask('key=s3cret-value and again s3cret-value!')).toBe(`key=${MASK} and again ${MASK}!`);
  });

  it.each(['on', '1', 'true', 'abc', 'abcd'])('should not mask the short value %s', (value) => {
    expect(maskerOf(value).mask(`FLAG=${value}`)).toBe(`FLAG=${value}`);
  });

  it('should mask the trimmed text of a value and keep the spaces around it', () => {
    expect(maskerOf(' abcde ').mask('x= abcde ')).toBe(`x= ${MASK} `);
  });

  it('should not mask a value that is 4 characters or fewer once trimmed', () => {
    expect(maskerOf('  abcd  ').mask('x=abcd')).toBe('x=abcd');
  });

  it('should count the string length in UTF-16 code units', () => {
    const astral = '\u{1F600}\u{1F600}\u{1F600}';

    expect(maskerOf(astral).mask(`a${astral}b`)).toBe(`a${MASK}b`);
    expect(maskerOf('\u{1F600}\u{1F600}').mask('\u{1F600}\u{1F600}')).toBe('\u{1F600}\u{1F600}');
  });

  it('should mask the longest value first when one contains another', () => {
    const masker = maskerOf('secret', 'secret-and-more');

    expect(masker.mask('v=secret-and-more')).toBe(`v=${MASK}`);
    expect(masker.mask('v=secret')).toBe(`v=${MASK}`);
  });

  it('should mask each trimmed line of a multi-line value that is over 4 characters', () => {
    const masker = maskerOf('{\n  "key": "abcdef123456"\n}');

    expect(masker.mask('"key": "abcdef123456"')).toBe(MASK);
    expect(masker.mask('{')).toBe('{');
    expect(masker.mask('}')).toBe('}');
  });

  it('should tell whether the texts to mask changed', () => {
    const masker = new OutputMasker();

    expect(masker.replace(['s3cret-value', 'on'])).toBe(true);
    expect(masker.replace(['on', ' s3cret-value ', 'abc'])).toBe(false);
    expect(masker.replace(['s3cret-value', 'other-secret'])).toBe(true);
    expect(masker.replace(['s3cret-value', 'other-secret2'])).toBe(true);
    expect(masker.replace(['s3cret-value'])).toBe(true);
  });

  it('should mask nothing without values, and forget the values it held before', () => {
    const masker = maskerOf('first-secret');
    masker.replace([]);

    expect(masker.mask('first-secret')).toBe('first-secret');
  });
});
