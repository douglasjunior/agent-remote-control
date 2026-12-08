import { FatalErrorReporter } from './fatal-error-reporter.js';
import { Translator } from './i18n/translator.js';


function create(language: 'en' | 'pt' | 'es' = 'en') {
  const calls: string[] = [];
  const reporter = new FatalErrorReporter({
    log: text => calls.push(`log ${text.split('\n')[0]}`),
    showErrorBox: (title, content) => calls.push(`box ${title} | ${content.replaceAll('\n', ' ')}`),
    exit: code => calls.push(`exit ${code}`),
    translate: new Translator(language).t,
  });
  return { calls, reporter };
}

describe('FatalErrorReporter', () => {
  it('should log the error, show it and exit with 1', () => {
    const { calls, reporter } = create();

    reporter.report(new Error('no folder'));

    expect(calls).toEqual([
      'log fatal_error: Error: no folder',
      'box ARC stopped | ARC ran into a problem and has to close.  no folder',
      'exit 1',
    ]);
  });

  it('should say what happened in the language in use', () => {
    const { calls, reporter } = create('pt');

    reporter.report(new Error('no folder'));

    expect(calls[1]).toBe('box O ARC parou | O ARC encontrou um problema e precisa fechar.  no folder');
  });

  it('should report what is not an Error', () => {
    const { calls, reporter } = create();

    reporter.report('plain text');

    expect(calls[0]).toBe('log fatal_error: plain text');
    expect(calls[1]).toContain('plain text');
  });

  it('should log an error without a stack by its message', () => {
    const { calls, reporter } = create();
    const error = new Error('bare');
    error.stack = undefined;

    reporter.report(error);

    expect(calls[0]).toBe('log fatal_error: bare');
  });

  it('should report only the first error', () => {
    const { calls, reporter } = create();

    reporter.report(new Error('first'));
    reporter.report(new Error('second'));

    expect(calls.filter(call => call.startsWith('exit'))).toHaveLength(1);
  });
});
