import type { MigrationInterface, QueryRunner } from 'typeorm';


export class AddProjectCommandMetadata1795290000000 implements MigrationInterface {
  name = 'AddProjectCommandMetadata1795290000000';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('ALTER TABLE "project_settings" ADD COLUMN "working_dir" text');
    await queryRunner.query('ALTER TABLE "project_settings" ADD COLUMN "recorded_by" text');
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('ALTER TABLE "project_settings" DROP COLUMN "recorded_by"');
    await queryRunner.query('ALTER TABLE "project_settings" DROP COLUMN "working_dir"');
  }
}
