import type { MigrationInterface, QueryRunner } from 'typeorm';


export class AddArtifactQuickLane1795320000000 implements MigrationInterface {
  name = 'AddArtifactQuickLane1795320000000';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('ALTER TABLE "artifact" ADD COLUMN "lane" text NOT NULL DEFAULT (\'full\')');
    await queryRunner.query('ALTER TABLE "artifact" ADD COLUMN "quick_claim_base_head" text');
    await queryRunner.query('ALTER TABLE "artifact" ADD COLUMN "quick_commits" text NOT NULL DEFAULT (\'[]\')');
    await queryRunner.query('CREATE UNIQUE INDEX "UQ_artifact_quick_claim_project" ON "artifact" ("project_name") WHERE "quick_claim_base_head" IS NOT NULL');
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('DROP INDEX "UQ_artifact_quick_claim_project"');
    await queryRunner.query('ALTER TABLE "artifact" DROP COLUMN "quick_commits"');
    await queryRunner.query('ALTER TABLE "artifact" DROP COLUMN "quick_claim_base_head"');
    await queryRunner.query('ALTER TABLE "artifact" DROP COLUMN "lane"');
  }
}
