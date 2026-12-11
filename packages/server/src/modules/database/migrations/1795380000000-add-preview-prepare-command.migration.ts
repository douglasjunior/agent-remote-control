import type { MigrationInterface, QueryRunner } from 'typeorm';


type StoredPreview = { readonly services?: unknown };

/**
 * A service of a project's preview has a prepare command: every stored service gets none, so the previews recorded
 * before it still read as previews. A stored preview that is not JSON stays as it is, unreadable as before.
 */
export class AddPreviewPrepareCommand1795380000000 implements MigrationInterface {
  name = 'AddPreviewPrepareCommand1795380000000';

  async up(queryRunner: QueryRunner): Promise<void> {
    const rows = await queryRunner.query('SELECT "project", "preview" FROM "project_preview"') as { project: string; preview: string }[];
    for (const row of rows) {
      const preview = parse(row.preview);
      if (preview === undefined || !Array.isArray(preview.services)) {
        continue;
      }
      const services = preview.services.map((service: unknown) => (typeof service === 'object' && service !== null ? { prepareCommand: null, ...service } : service));
      await queryRunner.query('UPDATE "project_preview" SET "preview" = ? WHERE "project" = ?', [JSON.stringify({ ...preview, services }), row.project]);
    }
  }

  async down(): Promise<void> {
    // A stored preview with a prepare command keeps it: the schema of the earlier version strips the unknown key.
  }
}

function parse(text: string): StoredPreview | undefined {
  try {
    const value: unknown = JSON.parse(text);
    return typeof value === 'object' && value !== null ? value as StoredPreview : undefined;
  } catch {
    return undefined;
  }
}
