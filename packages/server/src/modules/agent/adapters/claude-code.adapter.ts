import { Inject, Injectable, Optional } from '@nestjs/common';
import type { ChildProcess } from 'node:child_process';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { z } from 'zod';

import { IProcessRunnerPort } from '../../child-processes/ports/process-runner.port.js';
import { IAgentCliResolverPort } from '../ports/agent-cli-resolver.port.js';
import type { AgentConfig, AgentQuota, AgentQuotaBucket } from '../ports/agent.port.js';

import {
  AbstractAcpAdapter,
  type SessionConfigPreset,
} from './abstract-acp.adapter.js';


const CLAUDE_AGENT_ACP_ENTRY = '@agentclientprotocol/claude-agent-acp/dist/index.js';

const USAGE_REQUEST_ARGS = ['-p', '--input-format', 'stream-json', '--output-format', 'stream-json', '--verbose'];

/** `skip_behaviors` leaves out the scan of the week's transcripts, which the limits do not need. */
const USAGE_REQUEST = {
  type: 'control_request',
  request_id: 'usage',
  request: { subtype: 'get_usage', skip_behaviors: true },
};

const USAGE_WINDOW_SCHEMA = z.object({
  utilization: z.number().nullable(),
  resets_at: z.iso.datetime({ offset: true }).nullable(),
});

type UsageWindow = z.infer<typeof USAGE_WINDOW_SCHEMA>;

/** The fields of `SDKControlGetUsageResponse` (Claude Agent SDK) that hold a limit of the plan. */
const RATE_LIMITS_SCHEMA = z.object({
  five_hour: USAGE_WINDOW_SCHEMA.nullish(),
  seven_day: USAGE_WINDOW_SCHEMA.nullish(),
  seven_day_opus: USAGE_WINDOW_SCHEMA.nullish(),
  seven_day_sonnet: USAGE_WINDOW_SCHEMA.nullish(),
  model_scoped: z.array(USAGE_WINDOW_SCHEMA.extend({ display_name: z.string() })).nullish(),
});

const USAGE_RESPONSE_SCHEMA = z.object({
  type: z.literal('control_response'),
  response: z.object({ response: z.object({ rate_limits: RATE_LIMITS_SCHEMA.nullable() }) }),
});

const USAGE_LIMIT_LINE = /^(.+?):\s*(\d+(?:\.\d+)?)%\s+used\b(.*)$/;
const USAGE_RESET = /·\s*resets\s+([^·]+)/;
const USAGE_RESET_TIME = /^(?:([A-Z][a-z]{2})\s+(\d{1,2})(?:,\s*|\s+at\s+))?(\d{1,2})(?::(\d{2}))?\s*(am|pm)\s*\(([^)]+)\)$/i;
const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const DAY_MS = 86_400_000;

/**
 * Characters Claude Code keeps in context for the skill listing (`SLASH_COMMAND_TOOL_CHAR_BUDGET`).
 * The default, 1% of the context window, trims or drops skill descriptions once a project has a few
 * dozen skills, and the agent stops finding the right one.
 */
const SKILL_LISTING_CHAR_BUDGET = '100000';

/** Value of `CLAUDE_CODE_ARTIFACT` that enables Claude Code artifacts in the sessions the server starts. */
const ARTIFACT_ENABLED = '1';

/**
 * Sessions of the remote-controlled agent have no one to answer permission prompts, so they
 * run with `bypassPermissions`, the same full-access behavior of the agy bridge.
 */
const SESSION_PRESETS: readonly SessionConfigPreset[] = [{ category: 'mode', value: 'bypassPermissions' }];

@Injectable()
export class ClaudeCodeAdapter extends AbstractAcpAdapter {
  readonly agentName = 'claude';

  constructor(
    @Inject(IAgentCliResolverPort) cliResolver: IAgentCliResolverPort,
    @Inject(IProcessRunnerPort)
    private readonly processRunner: IProcessRunnerPort,
    @Optional() preferredConfig?: AgentConfig,
  ) {
    super(cliResolver, preferredConfig ?? {});
  }

  override async getQuota(): Promise<AgentQuota | undefined> {
    try {
      const buckets = await this.readUsageResponse() ?? await this.readUsageText();
      return buckets && { groups: [{ name: 'Claude Code', buckets }] };
    } catch (error) {
      this.logger.debug(
        `quota_failed: ${error instanceof Error ? error.message : 'Unknown error'}`,
      );
      return undefined;
    }
  }

  /**
   * Asks the CLI for the structured usage with the control request the Claude Agent SDK sends. The SDK marks it as
   * experimental, so a CLI that does not know it, or answers in another shape, resolves `undefined`.
   */
  private async readUsageResponse(): Promise<AgentQuotaBucket[] | undefined> {
    const { output } = await this.processRunner.run('claude', USAGE_REQUEST_ARGS, { input: `${JSON.stringify(USAGE_REQUEST)}\n` });
    for (const line of output.split('\n')) {
      const answer = USAGE_RESPONSE_SCHEMA.safeParse(this.parseJson(line));
      if (answer.success) return this.toBuckets(answer.data.response.response.rate_limits);
    }
    this.logger.debug('usage_response_unreadable: reading the text of /usage');
    return undefined;
  }

  /** The names are the labels of the text of `/usage`, so a limit keeps its id and name whichever source answers. */
  private toBuckets(limits: z.infer<typeof RATE_LIMITS_SCHEMA> | null): AgentQuotaBucket[] | undefined {
    if (!limits) return undefined;
    const windows: readonly (readonly [name: string, window: UsageWindow | null | undefined])[] = [
      ['Current session', limits.five_hour],
      ['Current week (all models)', limits.seven_day],
      ['Current week (Opus)', limits.seven_day_opus],
      ['Current week (Sonnet only)', limits.seven_day_sonnet],
      ...(limits.model_scoped ?? []).map(scoped => [`Current week (${scoped.display_name})`, scoped] as const),
    ];
    const buckets = windows.flatMap(([name, window]) => (typeof window?.utilization === 'number'
      ? [this.toBucket(name, window.utilization, window.resets_at ? new Date(window.resets_at).toISOString() : undefined)]
      : []));
    // A model may come both in a field of its own and in `model_scoped`.
    const distinct = [...new Map(buckets.map(bucket => [bucket.id, bucket])).values()];
    return distinct.length > 0 ? distinct : undefined;
  }

  private parseJson(line: string): unknown {
    try {
      return JSON.parse(line);
    } catch {
      return undefined;
    }
  }

  private toBucket(name: string, usedPercent: number, resetTime: string | undefined): AgentQuotaBucket {
    return {
      id: this.slug(name),
      name,
      window: this.windowOf(name),
      remainingFraction: Math.max(0, 1 - usedPercent / 100),
      resetTime,
    };
  }

  /**
   * Reads the text of `claude -p /usage`: one `<label>: <N>% used` line per limit, followed by segments separated by
   * `·`, of which only `resets <time> (<zone>)` matters. Other lines are ignored; resolves `undefined` when no limit
   * line is found.
   */
  private async readUsageText(): Promise<AgentQuotaBucket[] | undefined> {
    const { exitCode, output } = await this.processRunner.run('claude', ['-p', '/usage']);
    if (exitCode !== 0) return undefined;
    const now = new Date();
    const buckets: AgentQuotaBucket[] = [];
    for (const line of output.split('\n')) {
      const match = USAGE_LIMIT_LINE.exec(line.trim());
      if (!match) continue;
      const [, label, percent, details] = match;
      const reset = USAGE_RESET.exec(details!)?.[1];
      buckets.push(this.toBucket(label!, Number(percent), reset ? this.parseResetTime(reset, now) : undefined));
    }
    if (buckets.length === 0) {
      this.logger.debug('usage_text_unreadable: no limit line in the text of /usage');
      return undefined;
    }
    return buckets;
  }

  private windowOf(label: string): string {
    if (/session/i.test(label)) return '5h';
    if (/week/i.test(label)) return '7d';
    return 'limit';
  }

  private slug(label: string): string {
    return label.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  }

  /**
   * `/usage` prints resets as `Oct 30 at 11:29pm (America/Sao_Paulo)`, `Oct 30, 11:29pm (America/Sao_Paulo)`,
   * or `11:29pm (America/Sao_Paulo)` for the current day, always without a year. Resolves to the first
   * matching instant that is not in the past.
   */
  private parseResetTime(text: string, now: Date): string | undefined {
    const match = USAGE_RESET_TIME.exec(text.trim());
    if (!match) return undefined;
    const [, monthName, dayText, hourText, minuteText, meridiem, timeZone] = match;
    let hour = Number(hourText) % 12;
    if (meridiem?.toLowerCase() === 'pm') hour += 12;
    const minute = Number(minuteText ?? 0);
    try {
      const today = new Date(now.getTime() + this.zoneOffset(now.getTime(), timeZone!));
      let month = today.getUTCMonth();
      let day = today.getUTCDate();
      const year = today.getUTCFullYear();
      const dated = monthName !== undefined;
      if (dated) {
        month = MONTHS.indexOf(monthName.toLowerCase());
        day = Number(dayText);
        if (month < 0) return undefined;
      }
      let instant = this.wallClockToInstant(year, month, day, hour, minute, timeZone!);
      if (instant < now.getTime()) {
        instant = dated
          ? this.wallClockToInstant(year + 1, month, day, hour, minute, timeZone!)
          : instant + DAY_MS;
      }
      return new Date(instant).toISOString();
    } catch {
      return undefined;
    }
  }

  /** Offset in ms of `timeZone` from UTC at the given instant. */
  private zoneOffset(instant: number, timeZone: string): number {
    const parts = new Intl.DateTimeFormat('en-US', {
      timeZone,
      hourCycle: 'h23',
      year: 'numeric',
      month: 'numeric',
      day: 'numeric',
      hour: 'numeric',
      minute: 'numeric',
      second: 'numeric',
    }).formatToParts(new Date(instant));
    const value = (type: string): number =>
      Number(parts.find(part => part.type === type)?.value);
    const wallClock = Date.UTC(
      value('year'),
      value('month') - 1,
      value('day'),
      value('hour'),
      value('minute'),
      value('second'),
    );
    return wallClock - Math.floor(instant / 1000) * 1000;
  }

  private wallClockToInstant(
    year: number,
    month: number,
    day: number,
    hour: number,
    minute: number,
    timeZone: string,
  ): number {
    const naive = Date.UTC(year, month, day, hour, minute);
    const first = naive - this.zoneOffset(naive, timeZone);
    return naive - this.zoneOffset(first, timeZone);
  }

  protected spawnAgentProcess(): ChildProcess {
    const cwd = tmpdir();
    return this.processRunner.spawn(process.execPath, [this.resolveAgentEntry()], this.agentSpawnOptions(cwd, this.claudeVariables()));
  }

  protected override sessionConfigPresets(): readonly SessionConfigPreset[] {
    return SESSION_PRESETS;
  }

  private resolveAgentEntry(): string {
    return createRequire(import.meta.url).resolve(CLAUDE_AGENT_ACP_ENTRY);
  }

  /**
   * `CLAUDE_CODE_EXECUTABLE` makes the Claude Agent SDK run the user's `claude`. One inherited from the server's
   * environment is replaced, since a Claude Code session that started the server exports its own. Without a CLI the
   * agent does not start, because the SDK would run the binary of its own dependencies, which the desktop app does
   * not ship.
   */
  private claudeVariables(): NodeJS.ProcessEnv {
    return {
      SLASH_COMMAND_TOOL_CHAR_BUDGET: SKILL_LISTING_CHAR_BUDGET,
      CLAUDE_CODE_ARTIFACT: ARTIFACT_ENABLED,
      CLAUDE_CODE_EXECUTABLE: this.requireCli(),
    };
  }
}
