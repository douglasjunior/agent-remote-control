import { appToServerMessageSchema, serverToAppMessageSchema } from './supervisor-message.js';


describe('serverToAppMessageSchema', () => {
  it.each([
    { type: 'ready', port: 4317, token: 'secret' },
    { type: 'restart' },
    { type: 'notify', kind: 'question', title: 'ARC', body: 'A question waits', conversationId: 'c1' },
    { type: 'activity', runningTurns: 2 },
  ])('should accept $type', (message) => {
    expect(serverToAppMessageSchema.parse(message)).toEqual(message);
  });

  it('should accept a notify with no kind or a kind it does not know, leaving the English text to show', () => {
    const base = { type: 'notify', title: 'ARC', body: 'Something', conversationId: 'c1' };

    expect(serverToAppMessageSchema.parse(base)).toEqual(base);
    expect(serverToAppMessageSchema.parse({ ...base, kind: 'newer' })).toEqual(base);
  });

  it('should refuse a count of running turns that is negative or not whole', () => {
    expect(serverToAppMessageSchema.safeParse({ type: 'activity', runningTurns: -1 }).success).toBe(false);
    expect(serverToAppMessageSchema.safeParse({ type: 'activity', runningTurns: 1.5 }).success).toBe(false);
  });

  it('should refuse a port out of range and an unknown type', () => {
    expect(serverToAppMessageSchema.safeParse({ type: 'ready', port: 70_000, token: 'secret' }).success).toBe(false);
    expect(serverToAppMessageSchema.safeParse({ type: 'exit' }).success).toBe(false);
    expect(serverToAppMessageSchema.safeParse({ type: 'wayIn', lanUrl: 'http://192.168.1.20:4317/' }).success).toBe(false);
  });
});

describe('appToServerMessageSchema', () => {
  it('should accept shutdown and nothing else', () => {
    expect(appToServerMessageSchema.parse({ type: 'shutdown' })).toEqual({ type: 'shutdown' });
    expect(appToServerMessageSchema.safeParse({ type: 'setting', key: 'PORT', value: 4318 }).success).toBe(false);
  });
});
