import { describe, expect, it } from '@rstest/core';

import { buildFeatureScopePrompt } from './feature-scope.prompt.js';


describe('feature-scope.prompt', () => {
  it('should tell a single-project feature agent it works in its project clone', () => {
    expect(buildFeatureScopePrompt(['shop'])).toBe(
      'You work in project shop; your working folder is its clone.',
    );
  });

  it('should limit the changes of an agent to the projects of its feature, with the workspace root readable', () => {
    expect(buildFeatureScopePrompt(['shop', 'api'])).toBe(
      'You work from the workspace root and may read all of it; you may change files only in these project folders: shop, api.',
    );
  });
});
