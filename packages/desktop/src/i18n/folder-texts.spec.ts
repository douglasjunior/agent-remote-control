import { DESKTOP_FOLDER_PROBLEMS, DESKTOP_FOLDER_WARNINGS } from '@agent-remote-control/protocol/desktop-api';

import { folderProblemText, folderWarningText } from './folder-texts.js';
import { Translator } from './translator.js';


describe('folder texts', () => {
  it('should write every problem and warning in each language', () => {
    for (const language of ['en', 'pt', 'es'] as const) {
      const { t } = new Translator(language);
      for (const problem of DESKTOP_FOLDER_PROBLEMS) {
        expect(folderProblemText(problem, t)).not.toMatch(/^folderProblems\./);
      }
      for (const warning of DESKTOP_FOLDER_WARNINGS) {
        expect(folderWarningText(warning, t)).not.toMatch(/^folderWarnings\./);
      }
    }
  });

  it('should write the text of the language in use', () => {
    const { t } = new Translator('pt');

    expect(folderProblemText('notWritable', t)).toBe('O ARC não consegue gravar nesta pasta. Escolha outra.');
    expect(folderWarningText('longPath', new Translator('en').t)).toBe('This path is long, and task folders nest deep under it. Windows may refuse some of them.');
  });
});
