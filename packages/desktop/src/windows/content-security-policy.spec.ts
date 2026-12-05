import { rendererContentSecurityPolicy } from './content-security-policy.js';


describe('rendererContentSecurityPolicy', () => {
  it('should allow scripts only from the page itself and frames only on the loopback address', () => {
    const policy = rendererContentSecurityPolicy(false, 4317);

    expect(policy).toContain('default-src \'none\'');
    expect(policy).toContain('script-src \'self\';');
    expect(policy).toContain('frame-src http://127.0.0.1:*;');
    expect(policy).toContain('connect-src \'self\' ws://127.0.0.1:4317 http://127.0.0.1:4317');
    expect(policy).toContain('img-src \'self\' data: blob: http://127.0.0.1:4317;');
    expect(policy).toContain('object-src \'none\'');
    expect(policy).not.toContain('unsafe-eval');
  });

  it('should reach only the server port, and follow the port of each start', () => {
    const policy = rendererContentSecurityPolicy(false, 52000);

    expect(policy).toContain('connect-src \'self\' ws://127.0.0.1:52000 http://127.0.0.1:52000;');
    expect(policy).not.toContain('4317');
    expect(policy).not.toMatch(/(connect|img)-src[^;]*127\.0\.0\.1:\*/);
  });

  it('should accept any loopback port when the port is not given', () => {
    expect(rendererContentSecurityPolicy(true)).toContain('connect-src \'self\' ws://127.0.0.1:* http://127.0.0.1:*');
  });

  it('should let react-grab reach its own hosts in development only', () => {
    const development = rendererContentSecurityPolicy(true, 4317);

    expect(development).toContain('https://www.react-grab.com');
    expect(development).toContain('https://fonts.googleapis.com');
    expect(development).toContain('https://fonts.gstatic.com');
    expect(development).not.toContain('unsafe-eval');
    expect(rendererContentSecurityPolicy(false, 4317)).not.toContain('https://');
  });
});
