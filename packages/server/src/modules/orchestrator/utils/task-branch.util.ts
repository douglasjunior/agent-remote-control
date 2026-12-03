import { createHash } from 'node:crypto';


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

/**
 * `<prefix>/<artifact id>-<slug of its title>-<conversation tag>`, the name a branch takes when nobody named it. Task
 * ids restart in every conversation, and two conversations on one project would otherwise name the same branch, which
 * git refuses to check out in a second worktree.
 */
export function buildBranchName(prefix: 'feat' | 'design', conversationId: string, artifactId: string, title: string): string {
  const tag = createHash('sha256').update(conversationId).digest('hex').slice(0, 6);
  return `${prefix}/${artifactId.toLowerCase()}-${slugify(title)}-${tag}`;
}
