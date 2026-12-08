import type { ChildEnvironmentOptions, IChildEnvironmentPort } from '../ports/child-environment.port.js';


/** Passes only what a spec asks for, so it never depends on the environment of the machine that runs it. */
export class StubChildEnvironment implements IChildEnvironmentPort {
  readonly requests: ChildEnvironmentOptions[] = [];

  constructor(private readonly base: NodeJS.ProcessEnv = {}) {}

  build(options: ChildEnvironmentOptions = {}): NodeJS.ProcessEnv {
    this.requests.push(options);
    return { ...options.defaults, ...this.base, ...(options.cwd === undefined ? {} : { PWD: options.cwd }), ...options.variables };
  }
}
