import type { MigrationInterface, QueryRunner } from 'typeorm';


export class AddArtifactHistoryCodes1795350000000 implements MigrationInterface {
  name = 'AddArtifactHistoryCodes1795350000000';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('ALTER TABLE "artifact_history" ADD COLUMN "summary_code" text');
    await queryRunner.query('ALTER TABLE "artifact_history" ADD COLUMN "summary_params" text');
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('ALTER TABLE "artifact_history" DROP COLUMN "summary_params"');
    await queryRunner.query('ALTER TABLE "artifact_history" DROP COLUMN "summary_code"');
  }
}
