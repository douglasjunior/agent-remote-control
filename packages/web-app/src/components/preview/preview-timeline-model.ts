import type { MessageParams } from '@agent-remote-control/protocol/message-text';
import type { PreviewOutputSource, PreviewServicePhase, PreviewServiceState } from '@agent-remote-control/protocol/preview';

import type { PreviewView } from './preview-view.js';


/** Where a setup step or a phase of a service is. */
export type TimelineStatus = 'waiting' | 'running' | 'done' | 'failed';

/** Why an entry failed, as the server said it. */
export type TimelineFailure = { readonly error: string; readonly code?: string; readonly params?: MessageParams };

/** One row of the timeline: a setup step, or one phase of a service. */
export type TimelineEntry = {
  readonly key: string;
  readonly source: PreviewOutputSource;
  /** The setup step or the service. */
  readonly name: string;
  /** The phase of a service; a setup step has none. */
  readonly phase?: PreviewServicePhase;
  readonly status: TimelineStatus;
  readonly failure?: TimelineFailure;
  /** The shown preview needs it: every setup step does, and a service it depends on, directly or not. */
  readonly needed: boolean;
};

/** The setup steps, then the phases of each service of the run, in the order they run. */
export function timelineOf(view: PreviewView | null, service: string | null): readonly TimelineEntry[] {
  if (view === null || view.state.status === 'stopped') {
    return [];
  }
  const needed = neededBy(view.state.services, service);
  const steps = view.state.setup.map((step): TimelineEntry => ({
    key: `setup:${step.name}`,
    source: { kind: 'setup', step: step.name },
    name: step.name,
    status: step.status,
    ...(step.status === 'failed' && { failure: failureOf(step) }),
    needed: true,
  }));
  const phases = view.state.services.flatMap(state => state.phases.map((phase, index): TimelineEntry => {
    const status = phaseStatus(state, index);
    return {
      key: `service:${state.name}:${phase}`,
      source: { kind: 'service', service: state.name, phase },
      name: state.name,
      phase,
      status,
      ...(status === 'failed' && state.status === 'failed' && { failure: failureOf(state) }),
      needed: needed.has(state.name),
    };
  }));
  return [...steps, ...phases];
}

/**
 * The failed entries the shown preview needs, the causes first: a failure that only says a dependency did not start
 * comes after the others, and among each, the shown service's own first.
 */
export function failedEntries(entries: readonly TimelineEntry[], service: string | null): readonly TimelineEntry[] {
  const rank = (entry: TimelineEntry) => (entry.failure?.code === 'preview.dependencyFailed' ? 2 : 0) + (entry.name === service && entry.phase !== undefined ? 0 : 1);
  return entries
    .filter(entry => entry.status === 'failed' && entry.needed)
    .sort((left, right) => rank(left) - rank(right));
}

/** `service` and every service it depends on, directly or through another, among the ones the preview runs. */
function neededBy(services: readonly PreviewServiceState[], service: string | null): ReadonlySet<string> {
  const needed = new Set<string>();
  const pending = service === null ? [] : [service];
  while (pending.length > 0) {
    const name = pending.pop()!;
    const state = services.find(candidate => candidate.name === name);
    if (state !== undefined && !needed.has(name)) {
      needed.add(name);
      pending.push(...state.dependsOn);
    }
  }
  return needed;
}

/** Where the phase at `index` of a service is: the phases before the current one are done, the ones after it wait. */
function phaseStatus(state: PreviewServiceState, index: number): TimelineStatus {
  switch (state.status) {
    case 'waiting':
      return 'waiting';
    case 'running':
      return 'done';
    case 'starting':
    case 'failed': {
      const current = state.phases.indexOf(state.phase);
      if (index < current) {
        return 'done';
      }
      if (index > current) {
        return 'waiting';
      }
      return state.status === 'failed' ? 'failed' : 'running';
    }
  }
}

function failureOf({ error, code, params }: TimelineFailure): TimelineFailure {
  return { error, ...(code !== undefined && { code }), ...(params !== undefined && { params }) };
}
