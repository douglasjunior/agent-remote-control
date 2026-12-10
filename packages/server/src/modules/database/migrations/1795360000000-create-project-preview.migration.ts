import type { MigrationInterface, QueryRunner } from 'typeorm';


/**
 * A project's preview became setup steps and services, which the agents record again: the single commands of
 * `project_settings` are dropped, not carried over.
 */
export class CreateProjectPreview1795360000000 implements MigrationInterface {
  name = 'CreateProjectPreview1795360000000';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('CREATE TABLE "project_preview" ("project" text PRIMARY KEY NOT NULL, "preview" text NOT NULL)');
    await queryRunner.query('CREATE TABLE "project_preview_port" ("project" text NOT NULL, "service" text NOT NULL, "port" integer NOT NULL, PRIMARY KEY ("project", "service"))');
    await queryRunner.query('DROP TABLE "project_settings"');
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('CREATE TABLE "project_settings" ("project" text PRIMARY KEY NOT NULL, "setup_command" text, "dev_command" text, "build_command" text, "output_dir" text, "working_dir" text, "preview_port" integer)');
    await queryRunner.query('DROP TABLE "project_preview_port"');
    await queryRunner.query('DROP TABLE "project_preview"');
  }
}
