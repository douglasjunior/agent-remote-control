import { DetachedSupervisorAdapter } from './detached-supervisor.adapter.js';


describe('DetachedSupervisorAdapter', () => {
  it('should be detached and drop what it sends', () => {
    const adapter = new DetachedSupervisorAdapter();

    adapter.send();
    const unsubscribe = adapter.onMessage();

    expect(adapter.attached).toBe(false);
    expect(unsubscribe()).toBeUndefined();
  });
});
