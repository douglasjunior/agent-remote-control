import { useTemporaryDataDir } from '../../../test/temporary-data-dir.js';
import { createTestingModule } from '../../../test/testing-module.js';
import { ITurnActivityPort } from '../orchestrator/ports/turn-activity.port.js';

import { ISupervisorPort } from './ports/supervisor.port.js';
import { FakeSupervisor } from './testing/fake-supervisor.js';
import { TurnActivityReportModule } from './turn-activity-report.module.js';


describe('TurnActivityReportModule', () => {
  useTemporaryDataDir();

  it('should report the orchestrator\'s running turns to the app that supervises the server', async () => {
    const supervisor = new FakeSupervisor();
    const module = await createTestingModule({ imports: [TurnActivityReportModule] })
      .overrideProvider(ISupervisorPort).useValue(supervisor)
      .compile();

    await module.init();

    expect(module.get(ITurnActivityPort).runningTurns()).toBe(0);
    expect(supervisor.sent).toEqual([{ type: 'activity', runningTurns: 0 }]);
    await module.close();
  });
});
