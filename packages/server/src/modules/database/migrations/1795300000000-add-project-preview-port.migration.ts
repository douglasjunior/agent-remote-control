import type { MigrationInterface, QueryRunner } from 'typeorm';


export class AddProjectPreviewPort1795300000000 implements MigrationInterface {
  name = 'AddProjectPreviewPort1795300000000';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('ALTER TABLE "project_settings" ADD COLUMN "preview_port" integer');
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('ALTER TABLE "project_settings" DROP COLUMN "preview_port"');
  }
}
