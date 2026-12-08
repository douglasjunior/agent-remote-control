import { pnpmInvocation } from './pnpm.mjs';


describe('pnpmInvocation', () => {
  it('should run the pnpm executable directly outside Windows', () => {
    expect(pnpmInvocation(['--filter', '@scope/pkg', 'build'], 'linux'))
      .toEqual({ command: 'pnpm', args: ['--filter', '@scope/pkg', 'build'], shell: false });
    expect(pnpmInvocation([], 'darwin').shell).toBe(false);
  });

  it('should run the pnpm.cmd shim through a shell on Windows', () => {
    expect(pnpmInvocation(['--filter', '@scope/pkg', '--config.node-linker=hoisted', 'build'], 'win32'))
      .toEqual({ command: 'pnpm.cmd', args: ['--filter', '@scope/pkg', '--config.node-linker=hoisted', 'build'], shell: true });
  });

  it('should quote what cmd.exe would split or interpret', () => {
    expect(pnpmInvocation(['C:\\Users\\Jane Doe\\out', 'a&b', 'C:\\My Dir\\'], 'win32').args)
      .toEqual(['"C:\\Users\\Jane Doe\\out"', '"a&b"', '"C:\\My Dir\\\\"']);
  });

  it.each(['50%', 'say "hi"', 'one\ntwo'])('should refuse %j, which cmd.exe cannot carry unchanged', (argument) => {
    expect(() => pnpmInvocation([argument], 'win32')).toThrow('Cannot pass');
  });

  it('should default to the platform of the process', () => {
    expect(pnpmInvocation([]).shell).toBe(process.platform === 'win32');
  });
});
