import { StubTurnActivityPort } from '../../orchestrator/testing/stub-turn-activity.port.js';
import { FakeSupervisor } from '../testing/fake-supervisor.js';

import { TurnActivityReporterService } from './turn-activity-reporter.service.js';


describe('TurnActivityReporterService', () => {
  let turnActivity: StubTurnActivityPort;

  beforeEach(() => {
    turnActivity = new StubTurnActivityPort();
  });

  it('should tell the app the running turns once the application starts and on every change', () => {
    const supervisor = new FakeSupervisor();
    turnActivity.set(1);
    const reporter = new TurnActivityReporterService(supervisor, turnActivity);

    reporter.onApplicationBootstrap();
    turnActivity.set(2);
    turnActivity.set(0);

    expect(supervisor.sent).toEqual([
      { type: 'activity', runningTurns: 1 },
      { type: 'activity', runningTurns: 2 },
      { type: 'activity', runningTurns: 0 },
    ]);
  });

  it('should stop following the turns when the module is destroyed', () => {
    const supervisor = new FakeSupervisor();
    const reporter = new TurnActivityReporterService(supervisor, turnActivity);
    reporter.onApplicationBootstrap();

    reporter.onModuleDestroy();
    reporter.onModuleDestroy();
    turnActivity.set(1);

    expect(turnActivity.listening).toBe(0);
    expect(supervisor.sent).toEqual([{ type: 'activity', runningTurns: 0 }]);
  });

  it('should follow nothing when no app supervises the server', () => {
    const supervisor = new FakeSupervisor(false);
    const reporter = new TurnActivityReporterService(supervisor, turnActivity);

    reporter.onApplicationBootstrap();
    turnActivity.set(1);

    expect(turnActivity.listening).toBe(0);
    expect(supervisor.sent).toEqual([]);
  });
});
