import { projectSlug } from './project-slug.util.js';


describe('projectSlug', () => {
  it.each([
    ['My Shop', 'my-shop'],
    ['  Café  Olé!! ', 'cafe-ole'],
    ['../etc/passwd', 'etc-passwd'],
    ['Site 2.0', 'site-2-0'],
  ])('should turn "%s" into "%s"', (name, slug) => {
    expect(projectSlug(name)).toBe(slug);
  });

  it('should give nothing for a name without letters or numbers', () => {
    expect(projectSlug(' ?! ')).toBeNull();
  });
});
