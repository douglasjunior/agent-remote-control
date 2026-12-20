import { parseClientCommand } from './client-command.js';
import { BYTES_PER_MB, MAX_ATTACHMENTS, MAX_MENTION_QUERY_LENGTH, MAX_MESSAGE_LENGTH, MAX_SQUAD_NAME_LENGTH, MAX_UPLOAD_MB, UPLOAD_CHUNK_BYTES } from './limits.js';


describe('parseClientCommand', () => {
  it.each([
    { type: 'auth', token: 't' },
    { type: 'ping' },
    { type: 'conversation.list' },
    { type: 'conversation.create', requestId: 'r' },
    { type: 'conversation.history', conversationId: 'c' },
    { type: 'conversation.entries', conversationId: 'c', before: 200 },
    { type: 'conversation.rename', conversationId: 'c', title: 'Login flow' },
    { type: 'conversation.archive', conversationId: 'c', archived: true },
    { type: 'conversation.archive', conversationId: 'c', archived: false },
    { type: 'conversation.discard', conversationId: 'c' },
    { type: 'message.send', conversationId: 'c', text: 'hi' },
    { type: 'message.send', conversationId: 'c', text: 'see', attachments: [{ path: '.arc-uploads/c/a.png', name: 'a.png' }] },
    { type: 'message.send', conversationId: 'c', text: '', attachments: [{ path: '.arc-uploads/c/a.png', name: 'a.png' }] },
    { type: 'upload.start', uploadId: 'u', conversationId: 'c', name: 'a.png', size: 10 },
    { type: 'upload.chunk', uploadId: 'u', index: 0, dataBase64: 'AAEC' },
    { type: 'upload.finish', uploadId: 'u' },
    { type: 'upload.abort', uploadId: 'u' },
    { type: 'turn.cancel', conversationId: 'c' },
    { type: 'prompts.history', requestId: 'r' },
    { type: 'files.search', requestId: 'r', query: 'src/ap' },
    { type: 'files.search', requestId: 'r', query: '' },
    { type: 'files.close', requestId: 'r' },
    { type: 'agents.list' },
    { type: 'projects.list' },
    { type: 'preview.open', project: 'shop' },
    { type: 'preview.retry', project: 'shop' },
    { type: 'preview.open', project: 'shop', task: { conversationId: 'web-1', taskId: 'T-3' }, mode: 'bundled' },
    { type: 'preview.retry', project: 'shop', mode: 'bundled', service: 'store' },
    { type: 'preview.open', project: 'shop', service: 'admin' },
    { type: 'preview.rebuild', project: 'shop', task: { conversationId: 'web-1', taskId: 'T-3' }, service: 'store' },
    { type: 'preview.targets', conversationId: 'web-1' },
    { type: 'preview.choose', conversationId: 'web-1', project: 'shop', service: 'admin' },
    { type: 'preview.choices', conversationId: 'web-1' },
    { type: 'preview.output.watch', watchId: 'w1', project: 'shop', mode: 'dev', source: { kind: 'setup', step: 'install' } },
    { type: 'preview.output.watch', watchId: 'w2', project: 'shop', task: { conversationId: 'web-1', taskId: 'T-3' }, mode: 'bundled', source: { kind: 'service', service: 'store', phase: 'build' } },
    { type: 'preview.output.unwatch', watchId: 'w1' },
    { type: 'preview.ticket', requestId: 'r', project: 'shop', service: 'store', host: '192.168.0.10' },
    { type: 'preview.ticket', requestId: 'r', project: 'shop', task: { conversationId: 'web-1', taskId: 'T-3' }, service: 'store', host: '[::1]' },
    { type: 'project.variables.get', requestId: 'r', project: 'shop' },
    { type: 'project.variables.keys', requestId: 'r', project: 'shop' },
    { type: 'project.variables.save', requestId: 'r', project: 'shop', revision: '3', services: [{ service: 'api', variables: [{ key: 'API_KEY', value: 's3cret' }, { key: 'EMPTY', value: '' }] }] },
    { type: 'skills.list' },
    { type: 'skill.get', name: 'api-testing' },
    { type: 'settings.get' },
    { type: 'settings.set', requestId: 'r', changes: { DISCORD_BOT_TOKEN: 'token', QUESTION_TIMEOUT_MS: 0, SHELL_COMMAND_ENABLED: true } },
    { type: 'settings.reset', requestId: 'r', keys: ['QUESTION_TIMEOUT_MS'] },
    { type: 'settings.discord.test' },
    { type: 'settings.discord.test', token: 'token', guildId: '' },
    { type: 'artifacts.list', conversationId: 'c' },
    { type: 'artifact.get', conversationId: 'c', id: 'T-1' },
    {
      type: 'artifact.create',
      conversationId: 'c',
      requestId: 'r',
      artifact: { type: 'task', title: 'Login', parentId: 'F-1', dependsOn: ['T-2'], sections: { overview: 'Why' }, refinements: { business: true, design: true } },
    },
    { type: 'artifact.update', conversationId: 'c', requestId: 'r', id: 'T-1', changes: { status: 'ready', parentId: null, refinement: { design: 'done' } } },
    { type: 'artifact.comment', conversationId: 'c', requestId: 'r', id: 'T-1', text: 'Looks good' },
    { type: 'artifact.delete', conversationId: 'c', requestId: 'r', id: 'T-1' },
    { type: 'questions.pending' },
    { type: 'remote.link.get' },
    { type: 'lan.access.get' },
    { type: 'push.key' },
    { type: 'speech.install' },
    { type: 'speech.install', model: 'large-v3-turbo' },
    { type: 'speech.cancel' },
    { type: 'speech.remove' },
    { type: 'push.subscribe', requestId: 'r', subscription: { endpoint: 'https://fcm.googleapis.com/fcm/send/abc', keys: { p256dh: 'k', auth: 'a' } } },
    { type: 'push.unsubscribe', requestId: 'r', endpoint: 'https://fcm.googleapis.com/fcm/send/abc' },
    { type: 'quota.get' },
    { type: 'quota.get', refresh: true },
    { type: 'auth.status' },
    { type: 'auth.status', refresh: true },
    { type: 'auth.login', agentId: 'claude' },
    { type: 'auth.input', agentId: 'claude', text: 'abc#def' },
    { type: 'auth.cancel', agentId: 'claude' },
    { type: 'models.list', agentId: 'claude' },
    { type: 'efforts.list', agentId: 'claude', modelId: 'opus' },
    { type: 'profiles.get', conversationId: 'c' },
    { type: 'profiles.set', conversationId: 'c', agentId: 'claude' },
    { type: 'profiles.set', conversationId: 'c', roles: ['CEO', 'DEVELOPER'], agentId: 'claude', modelId: 'opus', effortId: 'high' },
    { type: 'squads.list' },
    { type: 'squads.save', name: 'Backend team', isDefault: false, profiles: { CEO: { agentId: 'claude' } } },
    {
      type: 'squads.save',
      id: 's',
      name: 'Backend team',
      description: 'APIs',
      isDefault: true,
      profiles: { CEO: { agentId: 'claude', modelId: 'opus', effortId: 'high' }, DEVELOPER: { agentId: 'codex' } },
    },
    { type: 'squads.delete', id: 's' },
    { type: 'squads.apply', conversationId: 'c', squadId: 's' },
    { type: 'retry.now', conversationId: 'c' },
    { type: 'retry.stop', conversationId: 'c' },
    { type: 'question.answer', conversationId: 'c', questionId: 'q1', answer: { kind: 'option', optionIndex: 2 } },
    { type: 'question.answer', conversationId: 'c', questionId: 'q1', answer: { kind: 'text', text: 'my answer' } },
  ])('should accept $type', (command) => {
    expect(parseClientCommand(command)).toEqual({ ok: true, value: command });
  });

  it('should accept a variables save that breaks the key and value rules, so the server answers with the issues', () => {
    const command = {
      type: 'project.variables.save',
      requestId: 'r',
      project: 'shop',
      revision: '1',
      services: [{ service: 'api', variables: Array.from({ length: 65 }, (_unused, index) => ({ key: `bad key ${index}`, value: 'x'.repeat(20_000) })) }],
    };

    expect(parseClientCommand(command)).toEqual({ ok: true, value: command });
  });

  it('should trim the message text', () => {
    const result = parseClientCommand({ type: 'message.send', conversationId: 'c', text: '  hi  ' });
    expect(result).toEqual({
      ok: true,
      value: { type: 'message.send', conversationId: 'c', text: 'hi' },
    });
  });

  it.each([
    ['unknown type', { type: 'nope' }],
    ['a blank conversation title', { type: 'conversation.rename', conversationId: 'c', title: '   ' }],
    ['an oversized conversation title', { type: 'conversation.rename', conversationId: 'c', title: 'x'.repeat(121) }],
    ['a discard without a conversation', { type: 'conversation.discard' }],
    ['an archive without the flag', { type: 'conversation.archive', conversationId: 'c' }],
    ['entries before the first position', { type: 'conversation.entries', conversationId: 'c', before: 0 }],
    ['a skill without a name', { type: 'skill.get', name: '' }],
    ['a setting reset without keys', { type: 'settings.reset', requestId: 'r', keys: [] }],
    ['a setting whose value is an object', { type: 'settings.set', requestId: 'r', changes: { DISCORD_BOT_TOKEN: { set: true } } }],
    ['an artifact without a title', { type: 'artifact.create', conversationId: 'c', requestId: 'r', artifact: { type: 'task', title: ' ', refinements: {} } }],
    ['an unknown artifact type', { type: 'artifact.create', requestId: 'r', artifact: { type: 'milestone', title: 'x', refinements: {} } }],
    ['an unknown artifact status', { type: 'artifact.update', conversationId: 'c', requestId: 'r', id: 'T-1', changes: { status: 'wip' } }],
    ['an unknown refinement kind', { type: 'artifact.update', conversationId: 'c', requestId: 'r', id: 'T-1', changes: { refinement: { visual: 'done' } } }],
    ['an unknown artifact section', { type: 'artifact.update', conversationId: 'c', requestId: 'r', id: 'T-1', changes: { sections: { notes: 'x' } } }],
    ['a blank artifact comment', { type: 'artifact.comment', requestId: 'r', id: 'T-1', text: '  ' }],
    ['a login without an agent', { type: 'auth.login' }],
    ['a blank login code', { type: 'auth.input', agentId: 'claude', text: '   ' }],
    ['an oversized login code', { type: 'auth.input', agentId: 'claude', text: 'x'.repeat(MAX_MESSAGE_LENGTH + 1) }],
    ['a preview of no project', { type: 'preview.open', project: '' }],
    ['a reading of output with an unknown phase', { type: 'preview.output.watch', watchId: 'w1', project: 'shop', mode: 'dev', source: { kind: 'service', service: 'store', phase: 'serve' } }],
    ['a reading of output with a long id', { type: 'preview.output.watch', watchId: 'w'.repeat(65), project: 'shop', mode: 'dev', source: { kind: 'setup', step: 'install' } }],
    ['a preview of a task with no id', { type: 'preview.open', project: 'shop', task: { conversationId: 'web-1', taskId: '' } }],
    ['a preview in an unknown mode', { type: 'preview.open', project: 'shop', mode: 'tunnel' }],
    ['missing fields', { type: 'auth' }],
    ['blank text', { type: 'message.send', conversationId: 'c', text: '   ' }],
    ['blank text with an empty attachment list', { type: 'message.send', conversationId: 'c', text: ' ', attachments: [] }],
    ['too many attachments', { type: 'message.send', conversationId: 'c', text: 'x', attachments: Array.from({ length: MAX_ATTACHMENTS + 1 }, () => ({ path: 'a', name: 'a' })) }],
    ['attachment without a name', { type: 'message.send', conversationId: 'c', text: 'x', attachments: [{ path: 'a' }] }],
    ['oversized upload', { type: 'upload.start', uploadId: 'u', conversationId: 'c', name: 'a', size: MAX_UPLOAD_MB * BYTES_PER_MB + 1 }],
    ['negative upload size', { type: 'upload.start', uploadId: 'u', conversationId: 'c', name: 'a', size: -1 }],
    ['oversized upload chunk', { type: 'upload.chunk', uploadId: 'u', index: 0, dataBase64: 'A'.repeat(Math.ceil(UPLOAD_CHUNK_BYTES / 3) * 4 + 1) }],
    ['negative chunk index', { type: 'upload.chunk', uploadId: 'u', index: -1, dataBase64: '' }],
    ['oversized text', { type: 'message.send', conversationId: 'c', text: 'a'.repeat(MAX_MESSAGE_LENGTH + 1) }],
    ['removed menu command', { type: 'config.open', conversationId: 'c', menu: 'agent' }],
    ['removed selection command', { type: 'selection.choose', conversationId: 'c', optionIndexes: [1] }],
    ['empty role list', { type: 'profiles.set', conversationId: 'c', roles: [], agentId: 'claude' }],
    ['profiles.set without an agent', { type: 'profiles.set', conversationId: 'c' }],
    ['squads.save with a blank name', { type: 'squads.save', name: '  ', isDefault: false, profiles: {} }],
    ['squads.save with a name too long', { type: 'squads.save', name: 'x'.repeat(MAX_SQUAD_NAME_LENGTH + 1), isDefault: false, profiles: {} }],
    ['squads.save without the default flag', { type: 'squads.save', name: 'A', profiles: {} }],
    ['squads.save with a profile without an agent', { type: 'squads.save', name: 'A', isDefault: false, profiles: { CEO: { modelId: 'm' } } }],
    ['squads.apply without a squad', { type: 'squads.apply', conversationId: 'c' }],
    ['prompts.history without a request id', { type: 'prompts.history' }],
    ['files.close without a request id', { type: 'files.close' }],
    ['files.search without a query', { type: 'files.search', requestId: 'r' }],
    ['oversized files.search query', { type: 'files.search', requestId: 'r', query: 'a'.repeat(MAX_MENTION_QUERY_LENGTH + 1) }],
    ['models.list without an agent', { type: 'models.list' }],
    ['answer without a question id', { type: 'question.answer', conversationId: 'c', answer: { kind: 'option', optionIndex: 2 } }],
    ['fractional option index', { type: 'question.answer', conversationId: 'c', questionId: 'q1', answer: { kind: 'option', optionIndex: 1.5 } }],
    ['blank text answer', { type: 'question.answer', conversationId: 'c', questionId: 'q1', answer: { kind: 'text', text: '  ' } }],
    ['unknown answer kind', { type: 'question.answer', conversationId: 'c', questionId: 'q1', answer: { kind: 'voice' } }],
    ['retry.now without a conversation', { type: 'retry.now' }],
    ['push.subscribe of an unknown push host', { type: 'push.subscribe', requestId: 'r', subscription: { endpoint: 'https://evil.example/x', keys: { p256dh: 'k', auth: 'a' } } }],
    ['preview.ticket without a host', { type: 'preview.ticket', requestId: 'r', project: 'shop', service: 'store' }],
    ['preview.ticket without a service', { type: 'preview.ticket', requestId: 'r', project: 'shop', host: 'arc.local' }],
    ['preview.rebuild without a service', { type: 'preview.rebuild', project: 'shop' }],
    ['a preview with a name too long', { type: 'preview.open', project: 'shop', service: 'x'.repeat(33) }],
    ['preview.ticket without a request id', { type: 'preview.ticket', project: 'shop', service: 'store', host: 'arc.local' }],
    ['preview.ticket with a host that carries a port', { type: 'preview.ticket', requestId: 'r', project: 'shop', service: 'store', host: 'arc.local:5173' }],
    ['preview.choose without a project', { type: 'preview.choose', conversationId: 'web-1', service: 'admin' }],
    ['preview.choose with a service name too long', { type: 'preview.choose', conversationId: 'web-1', project: 'shop', service: 'x'.repeat(33) }],
    ['preview.choices without a conversation', { type: 'preview.choices' }],
    ['project.variables.get without a request id', { type: 'project.variables.get', project: 'shop' }],
    ['project.variables.keys without a request id', { type: 'project.variables.keys', project: 'shop' }],
    ['project.variables.save without a request id', { type: 'project.variables.save', project: 'shop', revision: '1', services: [] }],
    ['project.variables.save without a revision', { type: 'project.variables.save', requestId: 'r', project: 'shop', services: [] }],
    ['project.variables.save with a service name that is not a preview name', { type: 'project.variables.save', requestId: 'r', project: 'shop', revision: '1', services: [{ service: 'x'.repeat(33), variables: [] }] }],
    ['project.variables.save with an empty service name', { type: 'project.variables.save', requestId: 'r', project: 'shop', revision: '1', services: [{ service: '', variables: [] }] }],
    ['project.variables.save with more than 16 services', { type: 'project.variables.save', requestId: 'r', project: 'shop', revision: '1', services: Array.from({ length: 17 }, (_unused, index) => ({ service: `s${index}`, variables: [] })) }],
    ['null', null],
    ['string', 'auth'],
  ])('should reject %s', (_label, data) => {
    const result = parseClientCommand(data);
    expect(result.ok).toBe(false);
    expect(result).toHaveProperty('error', expect.any(String));
  });

  it('should accept text of exactly the maximum length', () => {
    const text = 'a'.repeat(MAX_MESSAGE_LENGTH);
    expect(parseClientCommand({ type: 'message.send', conversationId: 'c', text }).ok).toBe(true);
  });

  it('should accept an answer with attachments only and refuse an empty one', () => {
    const command = (answer: unknown) => ({ type: 'question.answer', conversationId: 'c', questionId: 'q1', answer });

    expect(parseClientCommand(command({ kind: 'text', text: '', attachments: [{ path: 'a', name: 'a' }] })).ok).toBe(true);
    expect(parseClientCommand(command({ kind: 'text', text: '  ' })).ok).toBe(false);
  });
});
