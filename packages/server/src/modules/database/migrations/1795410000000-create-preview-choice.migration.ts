import type { MigrationInterface, QueryRunner } from 'typeorm';


/** The preview each conversation chose for each project, one row per conversation and project. No foreign key: a conversation of any channel keeps its choices. */
export class CreatePreviewChoice1795410000000 implements MigrationInterface {
  name = 'CreatePreviewChoice1795410000000';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      'CREATE TABLE "preview_choice" ("conversation_id" text NOT NULL, "project" text NOT NULL, "service" text NOT NULL, PRIMARY KEY ("conversation_id", "project"))',
    );
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('DROP TABLE "preview_choice"');
  }
}
