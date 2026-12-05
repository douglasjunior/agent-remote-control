import type { MigrationInterface, QueryRunner } from 'typeorm';


export class AddConversationDraft1795340000000 implements MigrationInterface {
  name = 'AddConversationDraft1795340000000';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('ALTER TABLE "conversation" ADD COLUMN "draft" boolean NOT NULL DEFAULT (0)');
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('ALTER TABLE "conversation" DROP COLUMN "draft"');
  }
}
