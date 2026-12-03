import { describe, expect, it } from '@rstest/core';

import { buildBranchName, slugify } from './task-branch.util.js';


describe('task branch names', () => {
  it('should turn a title into lowercase words joined by dashes', () => {
    expect(slugify('Login API: add /auth/login!')).toBe('login-api-add-auth-login');
  });

  it('should drop accents', () => {
    expect(slugify('Configuração do café')).toBe('configuracao-do-cafe');
  });

  it('should cut a long title without leaving a dash at the end', () => {
    const slug = slugify('A very long title that goes on and on and on past the limit of a branch');

    expect(slug.length).toBeLessThanOrEqual(40);
    expect(slug.endsWith('-')).toBe(false);
  });

  it('should fall back to a word when the title has nothing usable', () => {
    expect(slugify('???')).toBe('work');
  });

  it('should name the branch after the artifact and its title', () => {
    expect(buildBranchName('feat', 'T-3', 'Login API')).toBe('feat/t-3-login-api');
    expect(buildBranchName('design', 'T-3', 'Login API')).toBe('design/t-3-login-api');
  });
});
