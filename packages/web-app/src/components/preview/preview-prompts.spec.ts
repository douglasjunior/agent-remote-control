import { fixPreviewPrompt, setUpPreviewPrompt } from './preview-prompts.js';


describe('setUpPreviewPrompt', () => {
  it('should ask to set up the preview of the named project', () => {
    expect(setUpPreviewPrompt('shop')).toBe('Set up the preview of the project "shop".');
  });
});

describe('fixPreviewPrompt', () => {
  it('should state the project, the step, the error and the log, and ask for a fix', () => {
    expect(fixPreviewPrompt({ preview: null, project: 'shop', step: 'start', name: 'api', error: 'The service stopped', logs: ['a', 'b'], logsCut: false })).toBe([
      'The preview of the project "shop" failed while starting the service "api".',
      '',
      'Error: The service stopped',
      '',
      'The log:',
      '```',
      'a\nb',
      '```',
      '',
      'Fix the preview of the project "shop" and show it again.',
    ].join('\n'));
  });

  it('should name the task folder, the step and what failed', () => {
    expect(fixPreviewPrompt({ preview: null, project: 'shop', taskId: 'T-3', step: 'build', name: 'web', error: 'It stopped', logs: [], logsCut: false })).toBe([
      'The preview of the folder of task T-3 of the project "shop" failed while building the service "web".',
      '',
      'Error: It stopped',
      '',
      'Fix the preview of the folder of task T-3 of the project "shop" and show it again.',
    ].join('\n'));
    expect(fixPreviewPrompt({ preview: null, project: 'shop', step: 'setup', name: 'install', error: 'x', logs: [], logsCut: false })).toContain('while running the setup step "install"');
    expect(fixPreviewPrompt({ preview: null, project: 'shop', step: 'cleanup', name: 'db', error: 'x', logs: [], logsCut: false })).toContain('while cleaning up the service "db"');
  });

  it('should name the preview shown, to show it again, and a service that failed while preparing', () => {
    expect(fixPreviewPrompt({ preview: 'admin', project: 'shop', step: 'prepare', name: 'api', error: 'x', logs: [], logsCut: false })).toBe([
      'The preview "admin" of the project "shop" failed while preparing the service "api".',
      '',
      'Error: x',
      '',
      'Fix the preview "admin" of the project "shop" and show it again.',
    ].join('\n'));
  });

  it('should keep the last 150 lines and say the rest was cut', () => {
    const logs = Array.from({ length: 200 }, (_, index) => `line ${index + 1}`);

    const prompt = fixPreviewPrompt({ preview: null, project: 'shop', step: 'start', name: 'web', error: 'x', logs, logsCut: false });

    expect(prompt).toContain('The end of the log (the last 150 lines; earlier output was cut):');
    expect(prompt).toContain('line 51\n');
    expect(prompt).not.toContain('line 50\n');
    expect(prompt).toContain('line 200\n```');
  });

  it('should say earlier output was cut when the server shortened the log', () => {
    expect(fixPreviewPrompt({ preview: null, project: 'shop', step: 'start', name: 'web', error: 'x', logs: ['a'], logsCut: true })).toContain('The end of the log (earlier output was cut):');
  });

  it('should fence a log that contains backticks with a longer fence', () => {
    const prompt = fixPreviewPrompt({ preview: null, project: 'shop', step: 'start', name: 'web', error: 'x', logs: ['run ```npm```'], logsCut: false });

    expect(prompt).toContain('````\nrun ```npm```\n````');
  });
});
