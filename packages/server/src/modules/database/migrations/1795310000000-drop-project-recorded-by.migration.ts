import type { MigrationInterface, QueryRunner } from 'typeorm';


export class DropProjectRecordedBy1795310000000 implements MigrationInterface {
  name = 'DropProjectRecordedBy1795310000000';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('ALTER TABLE "project_settings" DROP COLUMN "recorded_by"');
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('ALTER TABLE "project_settings" ADD COLUMN "recorded_by" text');
  }
}
