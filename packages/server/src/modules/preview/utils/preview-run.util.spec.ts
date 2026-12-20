import { errorCodeOf } from './preview-run.util.js';


describe('errorCodeOf', () => {
  it('should give the code of an error when it is a string', () => {
    expect(errorCodeOf(Object.assign(new Error('spawn E2BIG with s3cret-value'), { code: 'E2BIG' }))).toBe('E2BIG');
  });

  it.each([
    ['an error with no code', new Error('boom')],
    ['an error with a numeric code', Object.assign(new Error('boom'), { code: 7 })],
    ['a string', 'boom'],
    ['null', null],
  ])('should give UNKNOWN for %s', (_name, error) => {
    expect(errorCodeOf(error)).toBe('UNKNOWN');
  });
});
