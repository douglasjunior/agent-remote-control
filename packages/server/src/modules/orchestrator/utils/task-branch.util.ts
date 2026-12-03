const MAX_SLUG_LENGTH = 40;

/** The title as the tail of a branch name: lowercase words joined by dashes, `work` when nothing usable is left. */
export function slugify(title: string): string {
  const slug = title
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .slice(0, MAX_SLUG_LENGTH)
    .replace(/^-+|-+$/g, '');
  return slug || 'work';
}

/** `<prefix>/<artifact id>-<slug of its title>`, the name a branch takes when nobody named it. */
export function buildBranchName(prefix: 'feat' | 'design', artifactId: string, title: string): string {
  return `${prefix}/${artifactId.toLowerCase()}-${slugify(title)}`;
}
