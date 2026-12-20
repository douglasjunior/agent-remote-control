import type { MigrationInterface, QueryRunner } from 'typeorm';


/** The environment variables of each service of a project's preview, one row per key; a key is unique ignoring case. */
export class CreateProjectServiceVariable1795400000000 implements MigrationInterface {
  name = 'CreateProjectServiceVariable1795400000000';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      'CREATE TABLE "project_service_variable" ("project" text NOT NULL, "service" text NOT NULL, "key" text NOT NULL COLLATE NOCASE, "value" text NOT NULL, PRIMARY KEY ("project", "service", "key"))',
    );
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('DROP TABLE "project_service_variable"');
  }
}
