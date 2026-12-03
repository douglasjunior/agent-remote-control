import type { MigrationInterface, QueryRunner } from 'typeorm';


export class CreatePushSubscriptions1795260000000 implements MigrationInterface {
  name = 'CreatePushSubscriptions1795260000000';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('CREATE TABLE "push_subscription" ("endpoint" text PRIMARY KEY NOT NULL, "p256dh" text NOT NULL, "auth" text NOT NULL, "created_at" text NOT NULL, "failure_count" integer NOT NULL DEFAULT (0), "failing_since" text)');
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('DROP TABLE "push_subscription"');
  }
}
