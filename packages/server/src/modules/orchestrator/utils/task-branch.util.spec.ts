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
    expect(buildBranchName('feat', 'conv-1', 'T-3', 'Login API')).toMatch(/^feat\/t-3-login-api-[0-9a-f]{6}$/);
    expect(buildBranchName('design', 'conv-1', 'T-3', 'Login API')).toMatch(/^design\/t-3-login-api-[0-9a-f]{6}$/);
  });

  it('should tell apart the same task of two conversations', () => {
    expect(buildBranchName('feat', 'conv-1', 'T-3', 'Login API')).not.toBe(buildBranchName('feat', 'conv-2', 'T-3', 'Login API'));
    expect(buildBranchName('feat', 'conv-1', 'T-3', 'Login API')).toBe(buildBranchName('feat', 'conv-1', 'T-3', 'Login API'));
  });
});
