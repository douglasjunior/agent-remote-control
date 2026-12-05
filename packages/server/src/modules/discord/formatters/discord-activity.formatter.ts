import { Injectable } from '@nestjs/common';

import type { AgentLoginEvent } from '../../agent/models/agent-auth.model.js';
import type { AgentUsage } from '../../agent/ports/agent.port.js';
import type { AgentQuotaReport } from '../../orchestrator/models/agent-quota-report.model.js';
import type { AgentProfileSettings, AgentSettings } from '../../orchestrator/models/agent-settings.model.js';
import type { AudioTranscript } from '../../orchestrator/models/audio-transcription.model.js';
import type { DelegationEvent } from '../../orchestrator/models/delegation-event.model.js';
import type { QuestionTimedOut } from '../../orchestrator/models/question-event.model.js';
import type { ShellCommandResult } from '../../orchestrator/models/shell-command-result.model.js';
import type { SkillActivity, TurnActivity } from '../../orchestrator/models/turn-activity.model.js';
import type { TurnAgentInfo } from '../../orchestrator/models/turn-agent-info.model.js';
import type { RetryPrompt } from '../../orchestrator/models/turn-retry.model.js';
import type { AnsweredQuestion, QuestionAsker, QuestionPrompt } from '../../orchestrator/models/user-question.model.js';
import { resolveProfile } from '../../orchestrator/utils/agent-profile.util.js';
import type { AgentAuthMenuEntry } from '../models/agent-auth-choice.model.js';
import type { AgentConfigSelection, SelectedValue } from '../models/agent-config-selection.model.js';


const FENCE_PATTERN = /^```\w*/;
// Discord only renders masked links for web URLs; any other target (file://, absolute or relative paths) shows up raw.
const LOCAL_LINK_PATTERN = /!?\[([^\]\n]+)\]\(<?(?!https?:\/\/|mailto:)[^\s)>]+>?(?:\s+"[^"\n]*")?\)/g;
const CLOSE_FENCE = '\n```';
const DEFAULT_LABEL = 'default';
const MAX_TOOL_DETAILS_LENGTH = 1800;
const QUOTA_BAR_LENGTH = 10;
const SKILL_ERROR_LENGTH = 200;
const QUOTA_WINDOW_LABELS: Readonly<Record<string, string>> = {
  '5h': '5h',
  '7d': 'Week',
  weekly: 'Week',
  monthly: 'Month',
};

@Injectable()
export class DiscordActivityFormatter {
  /** `role` names the agent behind a skill activity. */
  formatActivity(activity: TurnActivity, role?: string): string | null {
    if (activity.kind === 'skill') {
      return this.formatSkill(activity, role);
    }

    if (activity.kind === 'thought') {
      const text = activity.text.trim();
      if (!text) {
        return null;
      }
      const lines = this.stripLocalLinks(text).split('\n');
      return lines
        .map((line, index) => (index === 0 ? `> 💭 *${line}*` : `> *${line}*`))
        .join('\n');
    }

    if (activity.kind === 'tool') {
      switch (activity.status) {
        case 'in_progress':
          return `⏳ **Running**: \`${activity.title}\``;
        case 'completed': {
          const header = `✅ **Completed**: \`${activity.title}\``;
          const details = this.formatToolDetails(activity.details);
          return details ? `${header}\n${details}` : header;
        }
        case 'failed': {
          const header = `❌ **Failed**: \`${activity.title}\``;
          const details = this.formatToolDetails(activity.details);
          return details ? `${header}\n${details}` : header;
        }
        default:
          return null;
      }
    }

    return null;
  }

  private formatSkill(activity: SkillActivity, role = 'Agent'): string {
    const names = activity.names.map(name => `\`${name}\``).join(', ');
    if (activity.status === 'failed') {
      const verb = activity.action === 'read' ? 'read' : 'write';
      const reason = activity.error ? ` — ${this.truncate(activity.error, SKILL_ERROR_LENGTH)}` : '';
      return `⚠️ **${role}** could not ${verb} the skill ${names}${reason}`;
    }
    if (activity.action === 'read') {
      return `📘 **${role}** read the skill ${names}`;
    }
    return `📝 **${role}** ${activity.created ? 'created' : 'updated'} the skill ${names}`;
  }

  private truncate(text: string, length: number): string {
    return text.length > length ? `${text.slice(0, length - 1)}…` : text;
  }

  private formatToolDetails(details?: string): string | null {
    if (!details) {
      return null;
    }
    const trimmed = details.trim();
    if (!trimmed) {
      return null;
    }
    const lines = trimmed.split('\n');
    const hasMoreLines = lines.length > 5;
    const selectedLines = hasMoreLines ? lines.slice(0, 5) : lines;
    const lineSuffix = hasMoreLines ? `\n... (+${lines.length - 5} lines)` : '';
    const availableLength = MAX_TOOL_DETAILS_LENGTH - lineSuffix.length;
    let content = selectedLines.join('\n');
    if (content.length > availableLength) {
      content = `${content.slice(0, availableLength - 3).trimEnd()}...`;
    }
    return `\`\`\`\n${content}${lineSuffix}\n\`\`\``;
  }

  formatDelegation(event: DelegationEvent): string {
    if (event.phase === 'finished') {
      return `↩️ **${event.roleName} finished**${this.formatProject(event)} — the CEO is reviewing the result.`;
    }
    if (event.phase === 'failed') {
      return `⚠️ **${event.roleName} failed**${this.formatProject(event)} — the CEO is deciding what to do next.`;
    }
    if (event.phase === 'steered') {
      return `↪️ **${event.roleName} got new instructions**${this.formatProject(event)} — ${event.summary}`;
    }
    return `🔀 **Task delegated** to agent **${event.roleName}** (\`${event.role}\`)${this.formatProject(event)} — it is working on it now.`;
  }

  formatDelegateResult(event: DelegationEvent & { phase: 'finished' }): string {
    return `📋 **Response from agent ${event.roleName}** (\`${event.role}\`)${this.formatProject(event)}:\n${event.response.trim()}`;
  }

  formatDelegateFooter(event: DelegationEvent & { phase: 'finished' }): string {
    return `${this.formatAgentFooter(event.agentInfo, event.usage)} · ⏱️ ${(event.durationMs / 1000).toFixed(1)}s`;
  }

  formatAgentFooter(info: TurnAgentInfo, usage?: AgentUsage): string {
    const footer = `-# 🤖 ${info.roleName} (${info.agentName}) · 🧠 ${info.modelName ?? DEFAULT_LABEL} · ⚡ ${info.effortName ?? DEFAULT_LABEL}`;
    return usage ? `${footer} · 🪙 ${this.formatTokenCount(usage.totalTokens)} tokens` : footer;
  }

  /** Every open question of a round in one message: the agent's text once, the questions in order, then how to reply. */
  formatQuestions(prompts: readonly QuestionPrompt[]): string {
    const [first] = prompts;
    const lines = prompts.flatMap(prompt => this.formatQuestionBlock(prompt));
    const several = prompts.length > 1;
    const hasOptions = prompts.some(({ question }) => question.options.length > 0);
    lines.push(hasOptions
      ? '-# Reply with the option number or type another answer. /cancel stops everything.'
      : '-# Type your answer. /cancel stops everything.');
    if (several) {
      lines.push('-# Answer in any order: to pick a question, start a reply with its number and a colon, like `2: 1`. A reply without one answers the first open question.');
    }
    if (first?.timeout) {
      const unixSeconds = Math.round(first.timeout.expiresAt / 1000);
      const assumes = prompts.some(({ question }) => question.recommendedIndex);
      lines.push(assumes
        ? `-# ⏱️ Without a reply <t:${unixSeconds}:R>, the recommended answer is assumed for each open question.`
        : `-# ⏱️ Without a reply <t:${unixSeconds}:R>, the agent carries on without an answer.`);
    }
    if (first && first.waitingAskers > 0) {
      lines.push(`-# ⏳ ${first.waitingAskers} more agent(s) waiting for answers after this one.`);
    }
    const formatted = lines.join('\n');
    return first?.message ? `${first.message}\n\n${formatted}` : formatted;
  }

  formatAnswerRecorded(answered: AnsweredQuestion, remaining: readonly QuestionPrompt[]): string {
    const open = remaining.map(({ number }) => number).join(', ');
    return `✅ Answer to question ${answered.number} recorded. Still open: ${open}.`;
  }

  formatAnswerAlreadyGiven(): string {
    return '⚠️ That question was already answered.';
  }

  formatQuestionTimedOut({ asker, answered, timeoutMs }: QuestionTimedOut): string {
    const minutes = Math.max(1, Math.round(timeoutMs / 60_000));
    const outcomes = answered.map(({ question, number, answer, optionNumber }) => optionNumber
      ? `${number}. ${question.text} → assumed **${optionNumber}. ${answer}**`
      : `${number}. ${question.text} → no answer assumed, the agent decides how to proceed`);
    return [`⏱️ **No reply in ${minutes} min** · ${asker.roleName}${this.formatAskerProject(asker)}`, ...outcomes].join('\n');
  }

  formatRetry({ roleName, errorMessage, attempt, timeout }: RetryPrompt): string {
    const unixSeconds = Math.round(timeout.expiresAt / 1000);
    return [
      `❌ **${roleName} failed** — ${errorMessage}`,
      `-# ⏱️ Trying again automatically <t:${unixSeconds}:R> (attempt ${attempt}). Send any message to continue now, or /cancel to stop.`,
    ].join('\n');
  }

  formatRetryRequested(): string {
    return '🔁 Trying again now.';
  }

  formatInvalidAnswer(prompt: QuestionPrompt): string {
    return `⚠️ Invalid option. Reply with a number from 1 to ${prompt.question.options.length} or type another answer.\n\n${this.formatQuestions([{ ...prompt, message: undefined }])}`;
  }

  formatTranscripts(transcripts: readonly AudioTranscript[]): string {
    return transcripts
      .map(transcript => `🎙️ **${transcript.name}**\n${transcript.text.split('\n').map(line => `> ${line}`).join('\n')}`)
      .join('\n\n');
  }

  formatAnswersSent(asker: QuestionAsker): string {
    return `✅ Answers sent to **${asker.roleName}**${this.formatAskerProject(asker)}.`;
  }

  formatSelection(selection: AgentConfigSelection): string {
    const header = this.formatSelectionHeader(selection);
    const options = selection.options.map(option =>
      option.description
        ? `**${option.index}.** ${option.label} — ${option.description}`
        : `**${option.index}.** ${option.label}`);
    return [header, ...options].join('\n');
  }

  formatInvalidSelection(selection: AgentConfigSelection): string {
    return `⚠️ Invalid option. Reply only with a number from 1 to ${selection.options.length}.\n\n${this.formatSelection(selection)}`;
  }

  formatLanguageRequest(currentLanguage: string): string {
    return `🌐 **Current language**: ${currentLanguage}\nReply with the language the agents should use to talk to you, such as "Spanish" or "Português".`;
  }

  formatLanguageSet(language: string): string {
    return `✅ **Language saved**: ${language}`;
  }

  formatInvalidLanguage(): string {
    return '⚠️ Invalid language. Reply with just the language name, up to 64 characters, such as "Spanish".';
  }

  formatAgentAuthMenu(entries: readonly AgentAuthMenuEntry[]): string {
    const lines = entries.map(entry => `**${entry.index}.** ${entry.displayName} — ${this.formatAgentAuthStatus(entry)}`);
    return ['🔑 **Choose the agent to log in** by replying with the option number, or 0 to cancel:', ...lines].join('\n');
  }

  formatInvalidAgentAuthChoice(count: number): string {
    return `⚠️ Invalid option. Reply only with a number from 1 to ${count}, or 0 to cancel.`;
  }

  formatAgentAuthClosed(): string {
    return '🛑 **Login cancelled.**';
  }

  formatAgentAuthUnavailable(): string {
    return 'ℹ️ No agents with a CLI login are available.';
  }

  formatAgentLoginStarting(displayName: string): string {
    return `⏳ Starting the **${displayName}** login...`;
  }

  formatAgentLoginLink(displayName: string, url: string, code?: string): string {
    const lines = [`🔗 **${displayName} login** — open this link in your browser and sign in with your subscription account:`, url];
    if (code) {
      lines.push(`Enter this one-time code: \`${code}\``);
    }
    lines.push('⏳ Waiting for you to finish in the browser. Use /cancel to stop.');
    return lines.join('\n');
  }

  formatAgentLoginPrompt(): string {
    return '🔑 After signing in, reply in this thread with the code (or the full address) the browser shows. The message is deleted as soon as it is read.';
  }

  formatAgentLoginCodeReceived(): string {
    return '🔑 Code received. Waiting for the login to finish...';
  }

  formatAgentLoginCodeRejected(): string {
    return '⚠️ The login is no longer waiting for a code.';
  }

  formatAgentLoginResult(displayName: string, event: AgentLoginEvent): string | undefined {
    if (event.kind === 'completed') {
      return `✅ **${displayName}** is logged in.`;
    }
    if (event.kind === 'failed') {
      return `❌ **${displayName} login failed**: ${event.reason}`;
    }
    if (event.kind === 'cancelled') {
      return `🛑 **${displayName} login cancelled.**`;
    }
    return undefined;
  }

  formatShellResult(result: ShellCommandResult): string {
    const output = result.output.trimEnd().replaceAll('```', '`\u200b``');
    const lines = ['```', `$ ${result.command}`.replaceAll('```', '`\u200b``')];
    if (output) {
      lines.push(output);
    }
    lines.push('```');
    const status = this.describeShellStatus(result);
    return `${lines.join('\n')}\n${status}`;
  }

  private describeShellStatus(result: ShellCommandResult): string {
    const notes: string[] = [];
    if (result.truncated) {
      notes.push('output truncated to the last characters');
    }
    if (result.timedOut) {
      return ['⏱️ **Timed out**', ...notes].join(' · ');
    }
    if (result.cancelled) {
      return ['🛑 **Cancelled**', ...notes].join(' · ');
    }
    const marker = result.exitCode === 0 ? '✅' : '❌';
    return [`${marker} **Exit code ${result.exitCode}**`, ...notes].join(' · ');
  }

  formatQuota(reports: readonly AgentQuotaReport[]): string {
    if (reports.length === 0) {
      return 'ℹ️ No agent CLI was found in the PATH.';
    }
    return reports.map(report => this.formatAgentQuota(report)).join('\n\n');
  }

  private formatAgentQuota(report: AgentQuotaReport): string {
    const heading = `📊 **${report.agent.name} usage**`;
    if (report.status === 'failed') {
      return `${heading}\nℹ️ Usage could not be queried.`;
    }
    if (report.status === 'unsupported' || !report.quota) {
      return `${heading}\nℹ️ This agent does not expose usage information.`;
    }
    const { groups } = report.quota;
    const lines = [heading];
    for (const group of groups) {
      if (groups.length > 1) {
        lines.push('', `**${group.name}**`);
      }
      for (const bucket of group.buckets) {
        const label = QUOTA_WINDOW_LABELS[bucket.window] ?? bucket.name;
        const reset = this.formatReset(bucket.resetTime);
        lines.push(`${this.formatQuotaBar(bucket.remainingFraction)} ${label}${reset}`);
      }
    }
    return lines.join('\n');
  }

  private formatQuotaBar(remainingFraction: number): string {
    const fraction = Math.min(1, Math.max(0, remainingFraction));
    const used = 1 - fraction;
    const filled = Math.round(used * QUOTA_BAR_LENGTH);
    const bar = '▰'.repeat(filled) + '▱'.repeat(QUOTA_BAR_LENGTH - filled);
    const marker = fraction >= 0.5 ? '🟢' : fraction >= 0.2 ? '🟡' : '🔴';
    return `${marker} ${bar} ${Math.round(used * 100)}%`;
  }

  private formatReset(resetTime: string | undefined): string {
    const timestamp = resetTime ? Date.parse(resetTime) : Number.NaN;
    return Number.isNaN(timestamp) ? '' : ` · resets <t:${Math.floor(timestamp / 1000)}:R>`;
  }

  formatConfigured(settings: AgentSettings): string {
    const profile = resolveProfile(settings, 'CEO') ?? Object.values(settings.profiles)[0];
    if (!profile) {
      return '✅ **Settings saved for all profiles**';
    }
    return `✅ **Settings saved for all profiles**: 🤖 ${profile.agentName} · 🧠 ${profile.modelName ?? DEFAULT_LABEL} · ⚡ ${profile.effortName ?? DEFAULT_LABEL}`;
  }

  formatProfilesUpdated(
    updatedRoles: readonly SelectedValue[],
    profile: AgentProfileSettings,
  ): string {
    const roles = updatedRoles.map(role => role.name).join(', ');
    return `✅ **Profiles updated** (${roles}): 🤖 ${profile.agentName} · 🧠 ${profile.modelName ?? DEFAULT_LABEL} · ⚡ ${profile.effortName ?? DEFAULT_LABEL}`;
  }

  formatProfilesClosed(): string {
    return '✅ **Profile configuration closed.**';
  }

  formatSquadApplied(squadName: string): string {
    return `✅ **Squad applied**: ${squadName}\nUse /profiles to change a role.`;
  }

  formatSquadFailed(error: string): string {
    return `⚠️ **The squad could not be applied**: ${error}`;
  }

  formatSquadClosed(): string {
    return '✅ **Squad selection closed.**';
  }

  private formatAgentAuthStatus(entry: AgentAuthMenuEntry): string {
    if (entry.status === 'authenticated') {
      return entry.detail ? `✅ logged in (${entry.detail})` : '✅ logged in';
    }
    return entry.status === 'unauthenticated' ? '⚠️ not logged in' : '❔ status unknown';
  }

  private formatSelectionHeader(selection: AgentConfigSelection): string {
    if (selection.step === 'profile') {
      return '👥 **Choose the profiles to configure** — type numbers separated by commas, or 0 to exit:';
    }
    if (selection.step === 'squad') {
      return '👥 **Choose the squad to apply** by replying with the option number, or 0 to cancel:';
    }
    const header = this.formatInnerSelectionHeader(selection);
    return selection.targetRoles ? `${header}\nType 0 to go back to the profile list.` : header;
  }

  private formatInnerSelectionHeader(selection: AgentConfigSelection): string {
    if (selection.step === 'agent') {
      return '🤖 **Choose the agent** by replying with the option number:';
    }
    if (selection.step === 'model') {
      return selection.selectedAgent
        ? `🧠 **Choose the ${selection.selectedAgent.name} model** by replying with the option number:`
        : '🧠 **Choose the agent model** by replying with the option number:';
    }
    return `⚡ **Choose the effort for ${selection.selectedModel?.name}** by replying with the option number:`;
  }

  private formatTokenCount(tokens: number): string {
    if (tokens >= 1_000_000) {
      return `${(tokens / 1_000_000).toFixed(1)}M`;
    }
    if (tokens >= 1_000) {
      return `${(tokens / 1_000).toFixed(1)}k`;
    }
    return String(tokens);
  }

  stripLocalLinks(content: string): string {
    let insideFence = false;
    return content
      .split('\n')
      .map((line) => {
        if (FENCE_PATTERN.test(line)) {
          insideFence = !insideFence;
          return line;
        }
        return insideFence ? line : line.replace(LOCAL_LINK_PATTERN, '$1');
      })
      .join('\n');
  }

  splitMessage(content: string, maxLength = 2000): string[] {
    if (!content) {
      return [];
    }

    if (content.length <= maxLength) {
      return [content];
    }

    const chunks: string[] = [];
    let lines: string[] = [];
    let length = 0;
    let openFence: string | null = null;

    const append = (line: string): void => {
      length += (lines.length > 0 ? 1 : 0) + line.length;
      lines.push(line);
    };
    const room = (reserve: number): number =>
      maxLength - length - (lines.length > 0 ? 1 : 0) - reserve;
    const flush = (): void => {
      chunks.push(lines.join('\n') + (openFence ? CLOSE_FENCE : ''));
      lines = [];
      length = 0;
      if (openFence) {
        append(openFence);
      }
    };

    for (const line of content.split('\n')) {
      const fence = line.match(FENCE_PATTERN)?.[0];
      const nextFence: string | null = fence ? (openFence ? null : fence) : openFence;
      const reserve = nextFence ? CLOSE_FENCE.length : 0;

      if (line.length > room(reserve) && lines.length > 0) {
        flush();
      }

      let rest = line;
      while (rest.length > room(reserve)) {
        const capacity = Math.max(1, room(openFence ? CLOSE_FENCE.length : 0));
        append(rest.slice(0, capacity));
        rest = rest.slice(capacity);
        flush();
      }
      append(rest);
      openFence = nextFence;
    }

    chunks.push(lines.join('\n') + (openFence ? CLOSE_FENCE : ''));
    return chunks;
  }

  private formatQuestionBlock({ question, asker, number, total }: QuestionPrompt): string[] {
    return [
      `❓ **Question ${number}/${total}** · ${asker.roleName}${this.formatAskerProject(asker)}`,
      `**${question.text}**`,
      ...(question.rationale ? [`_Why it matters: ${question.rationale}_`] : []),
      ...question.options.map((option, index) =>
        `**${index + 1}.** ${option}${question.recommendedIndex === index + 1 ? ' _(recommended)_' : ''}`),
    ];
  }

  private formatAskerProject(asker: QuestionAsker): string {
    return asker.projectName ? ` (\`${asker.projectName}\`)` : '';
  }

  private formatProject(event: DelegationEvent): string {
    const project = event.projectName ? ` in project \`${event.projectName}\`` : '';
    const artifact = event.artifactId ? ` on \`${event.artifactId}\`` : '';
    return `${project}${artifact}`;
  }
}
