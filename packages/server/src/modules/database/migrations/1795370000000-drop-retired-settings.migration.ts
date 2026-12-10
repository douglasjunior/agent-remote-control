import type { MigrationInterface, QueryRunner } from 'typeorm';


const RETIRED_KEYS = ['AGENT_AUTH_ENABLED', 'AGENT_MCP_ENABLED', 'AGENT_CLI_CREDENTIAL_STORE', 'CODEX_PATH', 'CODEX_CONFIG', 'CURSOR_API_ENDPOINT', 'CURSOR_AUTH_TOKEN', 'STT_MODEL_PATH'];

/** Deletes the saved values of the settings the catalog dropped, a Cursor token among them. */
export class DropRetiredSettings1795370000000 implements MigrationInterface {
  name = 'DropRetiredSettings1795370000000';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DELETE FROM "setting" WHERE "key" IN (${RETIRED_KEYS.map(() => '?').join(', ')})`, RETIRED_KEYS);
  }

  async down(): Promise<void> {
    // The deleted values are gone, and no setting of the catalog reads them.
  }
}
