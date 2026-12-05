import { describe, expect, it } from '@rstest/core';

import { describeIssue } from './schema-message.js';
import { SETTING_SCHEMAS, settingViewSchema, userLanguageSchema } from './settings.js';


describe('settings', () => {
  it.each([
    ['DISCORD_GUILD_ID', '', ''],
    ['DISCORD_GUILD_ID', ' 12345678901234567 ', '12345678901234567'],
    ['WEB_ALLOWED_ORIGINS', 'http://localhost:5173, https://arc.example.com/', 'http://localhost:5173, https://arc.example.com/'],
    ['WEB_ALLOWED_ORIGINS', '', ''],
    ['REMOTE_URL', 'https://arc.example.com', 'https://arc.example.com'],
    ['REMOTE_URL', '', ''],
    ['STT_LANGUAGE', 'auto', 'auto'],
    ['STT_MODEL', 'large-v3-turbo-q5_0', 'large-v3-turbo-q5_0'],
    ['STT_WHISPER_BIN', '', ''],
    ['STT_FFMPEG_BIN', ' /opt/ffmpeg ', '/opt/ffmpeg'],
    ['WEB_ALLOWED_ORIGINS', 'app://arc, http://127.0.0.1:5174', 'app://arc, http://127.0.0.1:5174'],
    ['QUESTION_TIMEOUT_MS', 0, 0],
    ['PREVIEW_IDLE_TIMEOUT_MS', 0, 0],
    ['SESSION_IDLE_TIMEOUT_MS', 2_147_483_647, 2_147_483_647],
    ['WORKSPACE_DIR', ' /home/me/projects ', '/home/me/projects'],
    ['WORKSPACE_DIR', 'C:\\Users\\me', 'C:\\Users\\me'],
    ['WORKSPACE_DIR', '', ''],
    ['WEB_ACCESS_TOKEN', ' short ', 'short'],
    ['CODEX_CONFIG', '', ''],
    ['CODEX_CONFIG', '{"model":"o3"}', '{"model":"o3"}'],
    ['CURSOR_API_ENDPOINT', 'https://api.example.com', 'https://api.example.com'],
  ] as const)('should accept %s = %j', (key, value, parsed) => {
    expect(SETTING_SCHEMAS[key].parse(value)).toEqual(parsed);
  });

  it.each([
    ['DISCORD_GUILD_ID', 'home', 'A server ID is a number of 17 to 20 digits'],
    ['WEB_ALLOWED_ORIGINS', 'app://arc/page', 'List origins such as https://arc.example.com, separated by commas'],
    ['WEB_ALLOWED_ORIGINS', 'localhost:5173', 'List origins such as https://arc.example.com, separated by commas'],
    ['WEB_ALLOWED_ORIGINS', 'https://arc.example.com/app', 'List origins such as https://arc.example.com, separated by commas'],
    ['WEB_ALLOWED_ORIGINS', 'http://', 'List origins such as https://arc.example.com, separated by commas'],
    ['REMOTE_URL', 'http://arc.example.com', 'Use the HTTPS URL of a signaling server (HTTP only for localhost)'],
    ['STT_LANGUAGE', 'portuguese', 'Use auto or a two-letter language code such as en'],
    ['SESSION_IDLE_TIMEOUT_MS', 0, 'Use a number above 0'],
    ['QUESTION_TIMEOUT_MS', -1, 'Use 0 or more'],
    ['QUESTION_TIMEOUT_MS', 1.5, 'Use a whole number'],
    ['SESSION_IDLE_TIMEOUT_MS', 2_147_483_648, 'Use at most about 24 days'],
    ['TURN_RETRY_MAX_DELAY_MS', 2_147_483_648, 'Use at most about 24 days'],
    ['WORKSPACE_DIR', 'projects', 'Use the full path of a folder'],
    ['WEB_ACCESS_TOKEN', 'with space', 'Use up to 512 characters without spaces, or leave it empty to generate one'],
    ['PORT', 0, 'Use a port from 1 to 65535'],
    ['CODEX_CONFIG', '[1]', 'Use a JSON object'],
    ['CODEX_CONFIG', '{', 'Use a JSON object'],
    ['CURSOR_API_ENDPOINT', 'api.example.com', 'Use an HTTP or HTTPS URL'],
    ['AGENT_CLI_CREDENTIAL_STORE', 'a b', 'Use a store name such as file or keychain'],
  ] as const)('should refuse %s = %j with a message for the user', (key, value, message) => {
    expect(describeIssue(SETTING_SCHEMAS[key].safeParse(value).error?.issues[0]?.message ?? '').text).toBe(message);
  });

  it('should normalize a language name and refuse one that could break a prompt', () => {
    expect(userLanguageSchema.parse('  Brazilian   Portuguese ')).toBe('Brazilian Portuguese');
    expect(describeIssue(userLanguageSchema.safeParse(' ').error?.issues[0]?.message ?? '').text).toBe('Name a language');
    expect(describeIssue(userLanguageSchema.safeParse('x'.repeat(65)).error?.issues[0]?.message ?? '').text).toBe('A language name is shorter');
    expect(describeIssue(userLanguageSchema.safeParse('<script>').error?.issues[0]?.message ?? '').text).toBe('Leave out < > [ ] and backticks');
  });

  it('should show a secret only as whether it holds a value', () => {
    const secret = { key: 'DISCORD_BOT_TOKEN', group: 'discord', apply: 'live', envOnly: false, source: 'saved', kind: 'secret' };

    expect(settingViewSchema.parse({ ...secret, value: { set: true } })).toEqual({ ...secret, value: { set: true } });
    expect(settingViewSchema.safeParse({ ...secret, value: 'token' }).success).toBe(false);
  });
});
