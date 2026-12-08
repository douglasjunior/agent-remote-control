import { WebDraftOwnersService } from './web-draft-owners.service.js';


describe('WebDraftOwnersService', () => {
  it('should let only the creating connection take a draft, once', () => {
    const owners = new WebDraftOwnersService();
    owners.claim('web-1', 'a');

    expect(owners.take('web-1', 'b')).toBe(false);
    expect(owners.take('web-1', 'a')).toBe(true);
    expect(owners.take('web-1', 'a')).toBe(false);
  });

  it('should forget the drafts of a closed connection only', () => {
    const owners = new WebDraftOwnersService();
    owners.claim('web-1', 'a');
    owners.claim('web-2', 'b');

    owners.release('a');

    expect(owners.take('web-1', 'a')).toBe(false);
    expect(owners.take('web-2', 'b')).toBe(true);
  });
});
