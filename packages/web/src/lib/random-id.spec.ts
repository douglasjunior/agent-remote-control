import { randomId } from './random-id.js';


describe('randomId', () => {
  it('should return a version 4 UUID', () => {
    expect(randomId()).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  });

  it('should return a different id on every call', () => {
    expect(new Set(Array.from({ length: 50 }, () => randomId())).size).toBe(50);
  });
});
