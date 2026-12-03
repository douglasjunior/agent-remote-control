import type { MigrationInterface, QueryRunner } from 'typeorm';


export class CreateProjectSettings1795263000000 implements MigrationInterface {
  name = 'CreateProjectSettings1795263000000';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('CREATE TABLE "project_settings" ("project" text PRIMARY KEY NOT NULL, "setup_command" text, "dev_command" text)');
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('DROP TABLE "project_settings"');
  }
}
