import type { MigrationInterface, QueryRunner } from 'typeorm';


export class DropArtifactLane1795330000000 implements MigrationInterface {
  name = 'DropArtifactLane1795330000000';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('ALTER TABLE "artifact" DROP COLUMN "lane"');
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('ALTER TABLE "artifact" ADD COLUMN "lane" text NOT NULL DEFAULT (\'full\')');
  }
}
