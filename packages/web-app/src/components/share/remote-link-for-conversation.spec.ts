import { remoteLinkForConversation } from './remote-link-for-conversation.js';


describe('remoteLinkForConversation', () => {
  it('should add the conversation route after the instance path and keep the fragment', () => {
    expect(remoteLinkForConversation('https://arc.example.com/i/0123456789abcdef0123#fp=AAAA&token=secret', 'c1'))
      .toBe('https://arc.example.com/i/0123456789abcdef0123/c/c1#fp=AAAA&token=secret');
  });

  it('should tolerate a trailing slash', () => {
    expect(remoteLinkForConversation('https://arc.example.com/i/0123456789abcdef0123/#token=x', 'c1'))
      .toBe('https://arc.example.com/i/0123456789abcdef0123/c/c1#token=x');
  });
});
