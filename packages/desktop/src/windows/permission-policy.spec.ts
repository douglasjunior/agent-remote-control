import { PermissionPolicy } from './permission-policy.js';


const ORIGIN = 'http://127.0.0.1:4317';
const APP = `${ORIGIN}/c/c1`;

describe('PermissionPolicy', () => {
  const policy = new PermissionPolicy(() => ORIGIN);

  it('should grant the microphone and notifications to the web app', () => {
    expect(policy.allows({ permission: 'media', requestingUrl: APP, mediaTypes: ['audio'] })).toBe(true);
    expect(policy.allows({ permission: 'notifications', requestingUrl: APP })).toBe(true);
  });

  it.each([
    [undefined],
    [[]],
    [['video']],
    [['audio', 'video']],
  ])('should deny media that is not the microphone alone (%j)', (mediaTypes) => {
    expect(policy.allows({ permission: 'media', requestingUrl: APP, mediaTypes })).toBe(false);
  });

  it.each(['geolocation', 'clipboard-read', 'midi', 'openExternal', 'fullscreen'])('should deny %s', (permission) => {
    expect(policy.allows({ permission, requestingUrl: APP })).toBe(false);
  });

  it('should deny any other origin, such as the preview frame, and an address that does not parse', () => {
    expect(policy.allows({ permission: 'notifications', requestingUrl: 'http://127.0.0.1:5173/' })).toBe(false);
    expect(policy.allows({ permission: 'media', requestingUrl: 'https://example.com/', mediaTypes: ['audio'] })).toBe(false);
    expect(policy.allows({ permission: 'notifications', requestingUrl: 'nope' })).toBe(false);
  });

  it('should deny everything while the server has no origin', () => {
    expect(new PermissionPolicy(() => undefined).allows({ permission: 'notifications', requestingUrl: APP })).toBe(false);
  });
});
