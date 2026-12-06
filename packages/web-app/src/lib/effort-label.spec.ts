import { initializeI18n } from '../i18n/i18n.js';

import { effortLabel } from './effort-label.js';


describe('effortLabel', () => {
  it.each([
    ['en', 'xhigh', 'Extra high'],
    ['pt', 'low', 'Baixo'],
    ['pt', 'minimal', 'Mínimo'],
    ['es', 'medium', 'Medio'],
    ['es', 'max', 'Máximo'],
  ] as const)('should write the %s effort %s as %s', (language, id, label) => {
    initializeI18n(language);
    expect(effortLabel(id, 'Name from the agent')).toBe(label);
  });

  it('should keep the name the agent gave to an effort the app has no words for', () => {
    initializeI18n('pt');
    expect(effortLabel('turbo', 'Turbo')).toBe('Turbo');
    expect(effortLabel('toString', 'Own')).toBe('Own');
    expect(effortLabel(undefined, undefined)).toBeUndefined();
  });
});
