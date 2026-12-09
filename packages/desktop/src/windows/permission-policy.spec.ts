import { PermissionPolicy } from './permission-policy.js';


const ORIGIN = 'app://arc';
const APP = `${ORIGIN}/c/c1`;

describe('PermissionPolicy', () => {
  const microphone = { allow: rs.fn(async () => true) };
  const logged: string[] = [];
  const policy = new PermissionPolicy([ORIGIN, 'http://localhost:5174'], microphone, text => logged.push(text));

  beforeEach(() => {
    microphone.allow.mockReset().mockResolvedValue(true);
    logged.length = 0;
  });

  it('should ask the system for the microphone before granting it to the page', async () => {
    await expect(policy.decide({ permission: 'media', requestingUrl: APP, mediaTypes: ['audio'] })).resolves.toBe(true);
    microphone.allow.mockResolvedValue(false);
    await expect(policy.decide({ permission: 'media', requestingUrl: APP, mediaTypes: ['audio'] })).resolves.toBe(false);
    expect(logged).toEqual([]);
  });

  it('should log a failure to read or ask the system and refuse the microphone', async () => {
    microphone.allow.mockRejectedValueOnce(new Error('no answer')).mockRejectedValueOnce('gone');

    await expect(policy.decide({ permission: 'media', requestingUrl: APP, mediaTypes: ['audio'] })).resolves.toBe(false);
    await expect(policy.decide({ permission: 'media', requestingUrl: APP, mediaTypes: ['audio'] })).resolves.toBe(false);

    expect(logged).toEqual(['Reading the microphone permission failed: no answer', 'Reading the microphone permission failed: gone']);
  });

  it('should decide the other requests without the system, and refuse what the policy refuses', async () => {
    await expect(policy.decide({ permission: 'notifications', requestingUrl: APP })).resolves.toBe(true);
    await expect(policy.decide({ permission: 'media', requestingUrl: APP, mediaTypes: ['video'] })).resolves.toBe(false);
    await expect(policy.decide({ permission: 'media', requestingUrl: 'https://example.com', mediaTypes: ['audio'] })).resolves.toBe(false);
    expect(microphone.allow).not.toHaveBeenCalled();
  });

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

  it.each([['audio'], ['unknown'], [undefined]])('should pass a media check for the microphone or an unspecified one (%s)', (mediaType) => {
    expect(policy.allowsCheck({ permission: 'media', requestingUrl: ORIGIN, mediaType })).toBe(true);
  });

  it('should deny a media check for the camera or from another origin, and decide other checks like requests', () => {
    expect(policy.allowsCheck({ permission: 'media', requestingUrl: ORIGIN, mediaType: 'video' })).toBe(false);
    expect(policy.allowsCheck({ permission: 'media', requestingUrl: 'https://example.com', mediaType: 'audio' })).toBe(false);
    expect(policy.allowsCheck({ permission: 'notifications', requestingUrl: ORIGIN })).toBe(true);
    expect(policy.allowsCheck({ permission: 'geolocation', requestingUrl: ORIGIN })).toBe(false);
  });

  it.each(['geolocation', 'clipboard-read', 'midi', 'openExternal', 'fullscreen'])('should deny %s', (permission) => {
    expect(policy.allows({ permission, requestingUrl: APP })).toBe(false);
  });

  it('should deny any other origin, such as the preview frame, and an address that does not parse', () => {
    expect(policy.allows({ permission: 'notifications', requestingUrl: 'http://127.0.0.1:4317/' })).toBe(false);
    expect(policy.allows({ permission: 'media', requestingUrl: 'https://example.com/', mediaTypes: ['audio'] })).toBe(false);
    expect(policy.allows({ permission: 'notifications', requestingUrl: 'nope' })).toBe(false);
  });

  it('should grant the development server origin the same permissions', () => {
    expect(policy.allows({ permission: 'notifications', requestingUrl: 'http://localhost:5174/c/1' })).toBe(true);
  });
});
