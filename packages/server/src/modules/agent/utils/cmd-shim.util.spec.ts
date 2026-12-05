import { join } from 'node:path';

import { resolveCmdShim } from './cmd-shim.util.js';


const NPM_SHIM = [
  '@ECHO off',
  'IF EXIST "%dp0%\\node.exe" (',
  '  SET "_prog=%dp0%\\node.exe"',
  ')',
  'endLocal & goto #_undefined_# 2>NUL || title %COMSPEC% & "%_prog%"  "%dp0%\\node_modules\\@anthropic-ai\\claude-code\\cli.js" %*',
].join('\r\n');

describe('resolveCmdShim', () => {
  it('should resolve an npm shim to the script it runs, beside the shim', () => {
    expect(resolveCmdShim(join('/npm', 'claude.CMD'), () => NPM_SHIM)).toBe(join('/npm', 'node_modules', '@anthropic-ai', 'claude-code', 'cli.js'));
  });

  it('should read the older %~dp0 form', () => {
    expect(resolveCmdShim(join('/npm', 'claude.cmd'), () => '"%~dp0\\bin\\claude.exe" %*')).toBe(join('/npm', 'bin', 'claude.exe'));
  });

  it('should keep a path that is not a shim, a shim it cannot read and one with no target', () => {
    const read = rs.fn(() => 'echo hi');

    expect(resolveCmdShim('/usr/local/bin/claude', read)).toBe('/usr/local/bin/claude');
    expect(read).not.toHaveBeenCalled();
    expect(resolveCmdShim('C:\\npm\\claude.cmd', read)).toBe('C:\\npm\\claude.cmd');
    expect(resolveCmdShim('C:\\npm\\claude.cmd', () => {
      throw new Error('EACCES');
    })).toBe('C:\\npm\\claude.cmd');
  });
});
