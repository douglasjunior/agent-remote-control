/**
 * The one place that tells Windows from the rest. A POSIX child can lead a process group that one signal reaches
 * whole, and a CLI installed by a package manager runs as it is. On Windows a child leads no group, its tree ends with
 * `taskkill`, and a `.cmd` shim runs through `cross-spawn`.
 */
export const isWindows = (): boolean => process.platform === 'win32';
