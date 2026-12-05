import { createPreviewKit, PREVIEW_CONVERSATION } from '../testing/create-preview-kit.js';

import { IssuePreviewTicketUseCase } from './issue-preview-ticket.use-case.js';


describe('IssuePreviewTicketUseCase', () => {
  it('should issue a ticket when the dev preview is running', async () => {
    const kit = createPreviewKit(['shop']);
    await kit.projectSettings.save('shop', { devCommand: 'pnpm dev -- --port {port}' });
    kit.network.listening.add(5200);
    await kit.start.execute({ project: 'shop' });
    await rs.waitFor(() => expect(kit.sessions.state(kit.workspace.resolveRepositoryPath('shop'), 'shop').status).toBe('running'));
    const useCase = new IssuePreviewTicketUseCase(kit.targets, kit.sessions);

    const outcome = await useCase.execute({ project: 'shop', host: 'arc.local' });

    expect(outcome).toEqual({ ok: true, port: 5201, ticket: 'ticket-5201-1' });
  });

  it('should refuse when the target is unknown or not running', async () => {
    const kit = createPreviewKit(['shop']);
    const useCase = new IssuePreviewTicketUseCase(kit.targets, kit.sessions);

    expect(await useCase.execute({ project: 'missing', host: 'arc.local' })).toMatchObject({ ok: false, error: 'Unknown project "missing"' });
    expect(await useCase.execute({ project: 'shop', task: { conversationId: PREVIEW_CONVERSATION, taskId: 'T-1' }, host: 'arc.local' })).toMatchObject({
      ok: false,
      error: 'This preview is not running',
    });
  });
});
