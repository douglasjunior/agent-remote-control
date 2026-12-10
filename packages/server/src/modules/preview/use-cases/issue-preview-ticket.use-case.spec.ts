import { createPreviewKit, PREVIEW_CONVERSATION } from '../testing/create-preview-kit.js';

import { IssuePreviewTicketUseCase } from './issue-preview-ticket.use-case.js';


const PREVIEW = {
  setup: [],
  services: [{ name: 'web', command: 'vite --port {port}', directory: null, web: true, dependsOn: [], readyPort: null, buildCommand: null, outputDir: null }],
};

describe('IssuePreviewTicketUseCase', () => {
  it('should issue a ticket for a running web service', async () => {
    const kit = createPreviewKit(['shop']);
    await kit.projectPreviews.save('shop', PREVIEW);
    kit.network.listening.add(5200);
    await kit.start.execute({ project: 'shop', action: 'open' });
    await rs.waitFor(() => expect(kit.runs.servicePort('/workspaces/shop', 'web')).toBe(5200));
    const useCase = new IssuePreviewTicketUseCase(kit.targets, kit.runs);

    const outcome = await useCase.execute({ project: 'shop', service: 'web', host: 'arc.local' });

    expect(outcome).toEqual({ ok: true, port: 5201, ticket: 'ticket-5201-1' });
  });

  it('should refuse when the target is unknown or the service does not run', async () => {
    const kit = createPreviewKit(['shop']);
    const useCase = new IssuePreviewTicketUseCase(kit.targets, kit.runs);

    expect(await useCase.execute({ project: 'missing', service: 'web', host: 'arc.local' })).toMatchObject({ ok: false, error: 'Unknown project "missing"' });
    expect(await useCase.execute({ project: 'shop', task: { conversationId: PREVIEW_CONVERSATION, taskId: 'T-1' }, service: 'web', host: 'arc.local' })).toMatchObject({
      ok: false,
      error: 'This preview is not running',
    });
  });
});
