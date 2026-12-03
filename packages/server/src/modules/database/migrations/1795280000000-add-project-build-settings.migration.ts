import type { MigrationInterface, QueryRunner } from 'typeorm';


export class AddProjectBuildSettings1795280000000 implements MigrationInterface {
  name = 'AddProjectBuildSettings1795280000000';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('ALTER TABLE "project_settings" ADD COLUMN "build_command" text');
    await queryRunner.query('ALTER TABLE "project_settings" ADD COLUMN "output_dir" text');
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('ALTER TABLE "project_settings" DROP COLUMN "output_dir"');
    await queryRunner.query('ALTER TABLE "project_settings" DROP COLUMN "build_command"');
  }
}
