import { appToServerMessageSchema, serverToAppMessageSchema } from './supervisor-message.js';


describe('serverToAppMessageSchema', () => {
  it.each([
    { type: 'ready', port: 4317, token: 'secret', wayIn: { remoteLink: 'https://arc.example.com/i/abc' } },
    { type: 'portInUse', port: 4317 },
    { type: 'restart' },
    { type: 'wayIn', lanUrl: 'http://192.168.1.20:4317/' },
    { type: 'notify', title: 'ARC', body: 'A question waits', conversationId: 'c1' },
  ])('should accept $type', (message) => {
    expect(serverToAppMessageSchema.parse(message)).toEqual(message);
  });

  it('should refuse a port out of range and an unknown type', () => {
    expect(serverToAppMessageSchema.safeParse({ type: 'portInUse', port: 70_000 }).success).toBe(false);
    expect(serverToAppMessageSchema.safeParse({ type: 'exit' }).success).toBe(false);
  });
});

describe('appToServerMessageSchema', () => {
  it('should accept shutdown and setting', () => {
    expect(appToServerMessageSchema.parse({ type: 'shutdown' })).toEqual({ type: 'shutdown' });
    expect(appToServerMessageSchema.parse({ type: 'setting', key: 'PORT', value: 4318 })).toEqual({ type: 'setting', key: 'PORT', value: 4318 });
  });
});
