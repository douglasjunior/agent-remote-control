import { describe, expect, it } from '@rstest/core';

import { inferSetupCommand } from './setup-command.util.js';


describe('inferSetupCommand', () => {
  it.each([
    ['pnpm-lock.yaml', 'pnpm install --frozen-lockfile'],
    ['package-lock.json', 'npm ci'],
    ['yarn.lock', 'yarn install --frozen-lockfile'],
    ['bun.lock', 'bun install --frozen-lockfile'],
    ['uv.lock', 'uv sync --locked'],
    ['poetry.lock', 'poetry install'],
    ['composer.lock', 'composer install'],
  ])('should take %s as a sign of `%s`, which keeps the lockfile as it is', (lockfile, command) => {
    expect(inferSetupCommand(new Set(['README.md', lockfile]))).toEqual({ command });
  });

  it('should freeze Bundler through its variable, which no shell has to spell', () => {
    expect(inferSetupCommand(new Set(['Gemfile.lock']))).toEqual({ command: 'bundle install', env: { BUNDLE_FROZEN: 'true' } });
  });

  it('should prefer the first lockfile it knows when a repository has several', () => {
    expect(inferSetupCommand(new Set(['package-lock.json', 'pnpm-lock.yaml']))).toEqual({ command: 'pnpm install --frozen-lockfile' });
  });

  it('should assume no package manager when there is no lockfile', () => {
    expect(inferSetupCommand(new Set(['package.json', 'README.md']))).toBeUndefined();
  });
});
