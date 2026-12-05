import { isPushServiceUrl, pushPayloadSchema, pushSubscriptionSchema } from './push.js';


describe('isPushServiceUrl', () => {
  it.each([
    'https://fcm.googleapis.com/fcm/send/abc',
    'https://jmt17.google.com/fcm/send/abc',
    'https://updates.push.services.mozilla.com/wpush/v2/abc',
    'https://web.push.apple.com/abc',
    'https://wns2-par02p.notify.windows.com/w/?token=abc',
  ])('should accept %s', (url) => {
    expect(isPushServiceUrl(url)).toBe(true);
  });

  it.each([
    'http://fcm.googleapis.com/fcm/send/abc',
    'https://evil.example/fcm.googleapis.com',
    'https://notgoogleapis.com/x',
    'https://notgoogle.com/x',
    'https://localhost:3000/x',
    'not a url',
  ])('should refuse %s', (url) => {
    expect(isPushServiceUrl(url)).toBe(false);
  });
});

describe('pushSubscriptionSchema', () => {
  const subscription = { endpoint: 'https://fcm.googleapis.com/fcm/send/abc', keys: { p256dh: 'key', auth: 'secret' } };

  it('should accept a browser subscription and ignore its expiration time', () => {
    expect(pushSubscriptionSchema.parse({ ...subscription, expirationTime: null })).toEqual(subscription);
  });

  it('should refuse a subscription of an unknown host or without keys', () => {
    expect(pushSubscriptionSchema.safeParse({ ...subscription, endpoint: 'https://evil.example/x' }).success).toBe(false);
    expect(pushSubscriptionSchema.safeParse({ endpoint: subscription.endpoint }).success).toBe(false);
  });
});

describe('pushPayloadSchema', () => {
  it('should carry a type and a conversation id only', () => {
    expect(pushPayloadSchema.parse({ type: 'question', conversationId: 'web-1', body: 'secret' })).toEqual({ type: 'question', conversationId: 'web-1' });
    expect(pushPayloadSchema.parse({ type: 'quota', conversationId: 'web-1' })).toEqual({ type: 'quota', conversationId: 'web-1' });
    expect(pushPayloadSchema.safeParse({ type: 'other', conversationId: 'web-1' }).success).toBe(false);
  });
});
