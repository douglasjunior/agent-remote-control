import type { MigrationInterface, QueryRunner } from 'typeorm';


export class AddAgentSessionCwd1795270000000 implements MigrationInterface {
  name = 'AddAgentSessionCwd1795270000000';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('ALTER TABLE "agent_session" ADD COLUMN "cwd" text');
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('ALTER TABLE "agent_session" DROP COLUMN "cwd"');
  }
}
