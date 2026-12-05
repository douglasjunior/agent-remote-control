import { APP_USER_MODEL_ID } from './desktop-identity.js';


describe('desktop identity', () => {
  it('should use the id the installer registers on Windows', () => {
    expect(APP_USER_MODEL_ID).toBe('work.douglasjunior.arc');
  });
});
