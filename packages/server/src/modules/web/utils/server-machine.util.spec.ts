import { isOnServerMachine } from './server-machine.util.js';


describe('isOnServerMachine', () => {
  it('should place a local connection on the server\'s machine', () => {
    expect(isOnServerMachine({})).toBe(true);
    expect(isOnServerMachine({ viaRemote: false, fromNetwork: false })).toBe(true);
  });

  it.each([{ viaRemote: true }, { fromNetwork: true }])('should place a connection elsewhere (%o)', (traits) => {
    expect(isOnServerMachine(traits)).toBe(false);
  });
});
