import { initializeI18n } from '../../i18n/i18n.js';
import { sectionTexts } from '../settings-hub/settings-sections.js';
import { deviceLabel, formatDownloadSize, stepLabel } from '../speech/speech-format.js';

import { groupTitle, settingText } from './setting-texts.js';
import { formatInUnit, timeUnitOf, unitName } from './setting-units.js';


describe('setting texts', () => {
  it('should read in English and fall back to the key for a setting this app does not know', () => {
    expect(settingText('PORT')).toMatchObject({ label: 'Port' });
    expect(settingText('LOG_RETENTION_DAYS').unit).toBe('days');
    expect(settingText('NEW_SETTING')).toEqual({ label: 'NEW_SETTING', description: '' });
    expect(groupTitle('advanced', 'general')).toBe('Sessions and logs');
    expect(groupTitle('general', 'unknown')).toBe('unknown');
  });

  it('should say the language of the agents, not the interface, in the setting of the same name', () => {
    expect(settingText('USER_LANGUAGE').description).toContain('not the language of the interface');
  });

  it('should follow the language of the interface', () => {
    expect(settingText('PORT').label).toBe('Port');
    initializeI18n('pt');
    expect(settingText('PORT').label).toBe('Porta');
    expect(settingText('LOG_RETENTION_DAYS').unit).toBe('dias');
    expect(groupTitle('advanced', 'general')).toBe('Sessões e logs');
    expect(sectionTexts('speech').label).toBe('Fala');
    initializeI18n('es');
    expect(settingText('PORT').label).toBe('Puerto');
    expect(sectionTexts('network').label).toBe('Red');
  });

  it('should write sizes, steps, devices and durations in the language of the interface', () => {
    const view = { key: 'QUESTION_TIMEOUT_MS', kind: 'integer', defaultValue: 600_000 } as Parameters<typeof timeUnitOf>[0];
    const unit = timeUnitOf(view)!;
    initializeI18n('pt');
    expect(formatDownloadSize(487_601_967)).toBe('cerca de 490 MB');
    expect(stepLabel('tools', 'linux')).toBe('Baixando as ferramentas de fala');
    expect(deviceLabel({ kind: 'cpu' })).toBe('na CPU');
    expect(unitName(unit)).toBe('minutos');
    expect(formatInUnit(60_000, unit)).toBe('1 minuto');
    expect(formatInUnit(180_000, unit)).toBe('3 minutos');
  });
});
