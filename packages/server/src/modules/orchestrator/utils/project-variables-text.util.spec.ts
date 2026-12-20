import { describe, expect, it } from '@rstest/core';

import { refusalText, variablesListText } from './project-variables-text.util.js';


describe('variablesListText', () => {
  it('should list each service with its keys and whether each has a value, without any value', () => {
    const text = variablesListText('shop', [
      { service: 'api', keys: [{ key: 'A', hasValue: true }, { key: 'B', hasValue: false }] },
      { service: 'mysql', keys: [] },
    ]);

    expect(text).toBe([
      'Variables of project "shop":',
      '- api: A (has a value), B (no value)',
      '- mysql: no keys',
      'Keys with no value wait for the person to fill them in Preview → Variables; their values never reach you.',
    ].join('\n'));
  });

  it('should not mention waiting keys when every key has a value', () => {
    expect(variablesListText('shop', [{ service: 'api', keys: [{ key: 'A', hasValue: true }] }])).toBe('Variables of project "shop":\n- api: A (has a value)');
  });
});

describe('refusalText', () => {
  it('should write the reason followed by its code', () => {
    expect(refusalText({ error: 'Project "shop" has no recorded preview', code: 'projectVariables.noRecordedPreview' })).toBe('Project "shop" has no recorded preview (code: projectVariables.noRecordedPreview)');
  });

  it('should write only the reason when there is no code', () => {
    expect(refusalText({ error: 'Nope' })).toBe('Nope');
  });
});
