import { describe, expect, it } from '@rstest/core';

import { inferSetupCommand } from './setup-command.util.js';


describe('inferSetupCommand', () => {
  it.each([
    ['pnpm-lock.yaml', 'pnpm install --frozen-lockfile'],
    ['package-lock.json', 'npm ci'],
    ['yarn.lock', 'yarn install'],
    ['bun.lock', 'bun install --frozen-lockfile'],
    ['uv.lock', 'uv sync'],
    ['Gemfile.lock', 'bundle install'],
  ])('should take %s as a sign of `%s`', (lockfile, command) => {
    expect(inferSetupCommand(new Set(['README.md', lockfile]))).toBe(command);
  });

  it('should prefer the first lockfile it knows when a repository has several', () => {
    expect(inferSetupCommand(new Set(['package-lock.json', 'pnpm-lock.yaml']))).toBe('pnpm install --frozen-lockfile');
  });

  it('should assume no package manager when there is no lockfile', () => {
    expect(inferSetupCommand(new Set(['package.json', 'README.md']))).toBeUndefined();
  });
});
