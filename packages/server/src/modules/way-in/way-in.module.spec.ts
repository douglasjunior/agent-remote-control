import { useTemporaryDataDir } from '../../../test/temporary-data-dir.js';
import { createTestingModule } from '../../../test/testing-module.js';
import { ISupervisorPort } from '../host-supervisor/ports/supervisor.port.js';
import { FakeSupervisor } from '../host-supervisor/testing/fake-supervisor.js';

import { OsLanAddressAdapter } from './adapters/os-lan-address.adapter.js';
import { ProcessTerminalAdapter } from './adapters/process-terminal.adapter.js';
import { TerminalWayInPresenterAdapter } from './adapters/terminal-way-in-presenter.adapter.js';
import { ILanAddressPort } from './ports/lan-address.port.js';
import { ITerminalPort } from './ports/terminal.port.js';
import { IWayInPresenterPort } from './ports/way-in-presenter.port.js';
import { GetLanAccessUseCase } from './use-cases/get-lan-access.use-case.js';
import { WayInModule } from './way-in.module.js';


describe('WayInModule', () => {
  useTemporaryDataDir();

  const compile = (attached: boolean) => createTestingModule({ imports: [WayInModule] })
    .overrideProvider(ISupervisorPort).useValue(new FakeSupervisor(attached))
    .compile();

  it('should bind the terminal and LAN address ports and present on the terminal when no app supervises the server', async () => {
    const module = await compile(false);

    expect(module.get(ITerminalPort)).toBeInstanceOf(ProcessTerminalAdapter);
    expect(module.get(ILanAddressPort)).toBeInstanceOf(OsLanAddressAdapter);
    expect(module.get(IWayInPresenterPort)).toEqual([expect.any(TerminalWayInPresenterAdapter)]);
    expect(module.get(GetLanAccessUseCase)).toBeInstanceOf(GetLanAccessUseCase);
    await module.close();
  });

  it('should present nothing under an app that supervises the server, whose output must not hold the token', async () => {
    const module = await compile(true);

    expect(module.get(IWayInPresenterPort)).toEqual([]);
    await module.close();
  });
});
