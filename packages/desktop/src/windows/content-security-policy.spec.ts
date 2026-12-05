import { rendererContentSecurityPolicy } from './content-security-policy.js';


describe('rendererContentSecurityPolicy', () => {
  it('should allow scripts only from the page itself and frames only on the loopback address', () => {
    const policy = rendererContentSecurityPolicy(false);

    expect(policy).toContain('default-src \'none\'');
    expect(policy).toContain('script-src \'self\';');
    expect(policy).toContain('frame-src http://127.0.0.1:*;');
    expect(policy).toContain('connect-src \'self\' ws://127.0.0.1:* http://127.0.0.1:*');
    expect(policy).toContain('object-src \'none\'');
    expect(policy).not.toContain('unsafe-eval');
  });

  it('should let react-grab reach its own hosts in development only', () => {
    const development = rendererContentSecurityPolicy(true);

    expect(development).toContain('https://www.react-grab.com');
    expect(development).toContain('https://fonts.googleapis.com');
    expect(development).toContain('https://fonts.gstatic.com');
    expect(development).not.toContain('unsafe-eval');
    expect(rendererContentSecurityPolicy(false)).not.toContain('https://');
  });
});
