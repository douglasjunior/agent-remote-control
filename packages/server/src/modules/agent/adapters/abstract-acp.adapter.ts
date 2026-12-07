import { CodedError, messageOf } from '@agent-remote-control/protocol/server-message';
import {
  client,
  ndJsonStream,
  PROTOCOL_VERSION,
  type ClientApp,
  type ClientConnection,
  type McpServer,
  type ParamsParser,
  type PermissionOption,
  type SessionConfigOption,
  type SessionConfigSelectOption,
  type SessionConfigSelectOptions,
  type SessionNotification,
  type Usage,
} from '@agentclientprotocol/sdk';
import { Logger } from '@nestjs/common';
import type { ChildProcess } from 'node:child_process';
import { tmpdir } from 'node:os';
import { Readable, Writable } from 'node:stream';

import type { ProcessSpawnOptions } from '../../child-processes/ports/process-runner.port.js';
import { AGENT_CLI_SETTINGS } from '../constants/agent-cli-settings.constant.js';
import { AGENT_CLIS } from '../constants/agent-clis.constant.js';
import { AgentStreamDemux } from '../demux/agent-stream-demux.js';
import type { IAgentCliResolverPort } from '../ports/agent-cli-resolver.port.js';
import {
  AgentAuthRequiredError,
  AgentCliMissingError,
  PromptCancelledError,
  type AgentActivity,
  type AgentConfig,
  type AgentEffortState,
  type AgentMcpServer,
  type AgentModelInfo,
  type AgentModelState,
  type AgentUpdate,
  type AgentQuota,
  type AgentSessionOptions,
  type AgentUsage,
  type IAgentPort,
  type SteeringOutcome,
} from '../ports/agent.port.js';

import { ResumedSession, type SessionHandle } from './resumed-session.js';


type SessionConfigOptionSelect = SessionConfigOption & { type: 'select' };
type ConfigCategory = 'model' | 'thought_level' | 'mode' | 'permissions';

/** JSON-RPC code ACP agents answer `session/new` with while the CLI has no login. */
const AUTH_REQUIRED_CODE = -32000;
const CANCEL_ESCALATION_MS = 5_000;
const CANCEL_FORCE_GRACE_MS = 15_000;
const STEERING_METHOD = '_session/steering';
const STEERING_INJECTED_OUTCOME = 'injected';
const STEERING_PROMPT_REQUIRED_OUTCOME = 'promptRequired';

const PERMISSION_ALLOW_PREFERENCE: readonly PermissionOption['kind'][] = [
  'allow_always',
  'allow_once',
];

export type AgentExtensionRequest = {
  readonly method: string;
  readonly parseParams: ParamsParser<unknown>;
  readonly respond: () => unknown;
};

export type SessionConfigPreset = {
  readonly category: ConfigCategory;
  readonly value: string;
};

export const CANCEL_ABORT_PROMPT_TEXT =
  'The user requested cancellation. Immediately stop the current execution and every subagent you have spawned, and end your turn now. Do not start any new actions.';

export abstract class AbstractAcpAdapter implements IAgentPort {
  private connection: ClientConnection | null = null;
  private activeSession: SessionHandle | null = null;
  private subprocess: ChildProcess | null = null;
  currentSessionId: string | undefined = undefined;
  private readonly activityListeners = new Set<
    (activity: AgentActivity) => void
  >();

  private readonly demux = new AgentStreamDemux(activity =>
    this.emitActivity(activity));

  private stderrBuffer = '';
  private stderrListener: ((chunk: Buffer) => void) | null = null;
  private transportLostListener: ((reason: unknown) => void) | null = null;
  private missingBinaryError: Error | null = null;
  private cachedConfigOptions: SessionConfigOption[] = [];
  private preferredConfig: AgentConfig;
  protected readonly logger = new Logger(this.constructor.name);

  lastAgentMessage = '';
  private _lastRoundUsage: AgentUsage | undefined;
  private cancelPending = false;
  private forcePromptCompletion: (() => void) | null = null;
  private cancelTimeoutHandle: ReturnType<typeof setTimeout> | null = null;
  private cancelledSeq = 0;
  private steeringSupported = false;
  private loadSessionSupported = false;
  private httpMcpSupported = false;

  get supportsSteering(): boolean {
    return this.steeringSupported;
  }

  get supportsHttpMcp(): boolean {
    return this.httpMcpSupported;
  }

  readonly keepsSessionDirectory: boolean = false;

  constructor(
    protected readonly cliResolver: IAgentCliResolverPort,
    preferredConfig: AgentConfig = {},
  ) {
    this.preferredConfig = preferredConfig;
  }

  /** The path of this agent's CLI; without one nothing is spawned. */
  protected requireCli(): string {
    const path = this.cliResolver.resolve(this.agentName);
    if (!path) {
      throw new AgentCliMissingError(AGENT_CLIS[this.agentName]!.displayName);
    }
    return path;
  }

  async getLastRoundUsage(): Promise<AgentUsage | undefined> {
    if (this._lastRoundUsage || !this.currentSessionId) {
      return this._lastRoundUsage;
    }
    try {
      this._lastRoundUsage = await this.collectFallbackUsage(
        this.currentSessionId,
      );
    } catch (error) {
      this.logger.debug(
        `fallback_usage_failed: ${error instanceof Error ? error.message : 'Unknown error'}`,
      );
    }
    return this._lastRoundUsage;
  }

  async getQuota(): Promise<AgentQuota | undefined> {
    return undefined;
  }

  protected abstract spawnAgentProcess(): ChildProcess;

  abstract readonly agentName: string;

  protected mapModel(option: SessionConfigSelectOption): AgentModelInfo {
    return {
      modelId: option.value,
      name: option.name,
      displayName: option.name,
      description:
        option.description && option.description !== option.name
          ? option.description
          : undefined,
    };
  }

  /** The agent runs in `cwd` with piped stdio, the settings its CLI reads from the environment and `env` on top. */
  protected agentSpawnOptions(cwd: string, env?: NodeJS.ProcessEnv): ProcessSpawnOptions {
    return { cwd, stdio: ['pipe', 'pipe', 'pipe'], env, settings: AGENT_CLI_SETTINGS };
  }

  protected async collectFallbackUsage(
    _sessionId: string,
  ): Promise<AgentUsage | undefined> {
    return undefined;
  }

  protected agentExtensionRequests(): readonly AgentExtensionRequest[] {
    return [];
  }

  protected sessionConfigPresets(): readonly SessionConfigPreset[] {
    return [];
  }

  async connect(): Promise<void> {
    if (this.connection) {
      return;
    }

    this.stderrBuffer = '';
    this.missingBinaryError = null;

    try {
      const proc = this.spawnAgentProcess();
      this.subprocess = proc;

      if (!proc.stdin || !proc.stdout || !proc.stderr) {
        throw new Error(
          'Agent process was spawned without piped stdio streams.',
        );
      }

      this.stderrListener = (chunk: Buffer) => {
        this.stderrBuffer += chunk.toString('utf8');
      };
      proc.stderr.on('data', this.stderrListener);

      const transportLostListener = (reason: unknown) => {
        if (this.isMissingBinaryError(reason)) {
          this.missingBinaryError = reason;
        }
        this.handleTransportLost(reason);
      };
      this.transportLostListener = transportLostListener;
      proc.once('exit', transportLostListener);
      proc.once('error', transportLostListener);

      const input = Writable.toWeb(proc.stdin) as WritableStream<Uint8Array>;
      const output = Readable.toWeb(proc.stdout) as ReadableStream<Uint8Array>;
      const stream = ndJsonStream(input, output);

      let app: ClientApp = client()
        .onNotification('session/update', ({ params }) => {
          this.syncConfigOptions(params);
          this.logNotice(params);
          if (this.activeSession instanceof ResumedSession) {
            this.activeSession.route(params);
          }
        })
        .onRequest('session/request_permission', ({ params }) => ({
          outcome: {
            outcome: 'selected' as const,
            optionId: this.pickPermissionOption(params.options),
          },
        }));

      for (const extension of this.agentExtensionRequests()) {
        app = app.onRequest(extension.method, extension.parseParams, () =>
          extension.respond());
      }

      const connection = app.connect(stream);

      const initializeResponse = await connection.agent.request(
        'initialize',
        {
          protocolVersion: PROTOCOL_VERSION,
          // Without it, agents send their notices as message text, which reaches the conversation as the agent's own words.
          clientCapabilities: { session: { notices: {} } },
        },
      );

      this.steeringSupported = this.readSteeringSupport(initializeResponse);
      this.loadSessionSupported = this.readLoadSessionSupport(initializeResponse);
      this.httpMcpSupported = this.readHttpMcpSupport(initializeResponse);
      this.logger.debug(
        `capabilities_detected: steering=${this.steeringSupported} loadSession=${this.loadSessionSupported} httpMcp=${this.httpMcpSupported}`,
      );
      this.connection = connection;
    } catch (err) {
      if (err instanceof AgentCliMissingError) {
        this.releaseTransport();
        throw err;
      }
      const error = this.missingBinaryError
        ? this.buildMissingBinaryError(this.missingBinaryError)
        : this.buildTransportError(err, 'connect');
      this.releaseTransport();
      throw error;
    }

    await this.discoverConfigOptions(this.connection);
  }

  private isMissingBinaryError(reason: unknown): reason is Error {
    return reason instanceof Error && (reason as NodeJS.ErrnoException).code === 'ENOENT';
  }

  private buildMissingBinaryError(spawnError: Error): Error {
    this.logger.error(`transport_error (connect): ${spawnError.message}`);
    return new CodedError(
      messageOf('agent.binaryNotFound', { agentId: this.agentName, detail: spawnError.message }),
      { cause: spawnError },
    );
  }

  private readSteeringSupport(initializeResponse: unknown): boolean {
    const meta = (
      initializeResponse as
        { _meta?: { steering?: { supported?: unknown } } } | undefined
    )?._meta;
    return meta?.steering?.supported === true;
  }

  private readLoadSessionSupport(initializeResponse: unknown): boolean {
    const capabilities = (
      initializeResponse as
        { agentCapabilities?: { loadSession?: unknown } } | undefined
    )?.agentCapabilities;
    return capabilities?.loadSession === true;
  }

  private readHttpMcpSupport(initializeResponse: unknown): boolean {
    const capabilities = (
      initializeResponse as
        { agentCapabilities?: { mcpCapabilities?: { http?: unknown } } } | undefined
    )?.agentCapabilities;
    return capabilities?.mcpCapabilities?.http === true;
  }

  private toAcpMcpServers(servers: readonly AgentMcpServer[] | undefined): McpServer[] {
    if (!servers?.length) {
      return [];
    }
    if (!this.httpMcpSupported) {
      this.logger.debug(`http_mcp_unsupported: ${servers.map(server => server.name).join(', ')} left out`);
      return [];
    }
    return servers.map(server => ({
      type: 'http',
      name: server.name,
      url: server.url,
      headers: Object.entries(server.headers).map(([name, value]) => ({ name, value })),
    }));
  }

  private handleTransportLost(reason: unknown): void {
    this.logger.warn(`agent_process_exited: ${String(reason)}`);
    this.discardSessionAndTransport();
  }

  private pickPermissionOption(options: readonly PermissionOption[]): string {
    for (const kind of PERMISSION_ALLOW_PREFERENCE) {
      const match = options.find(option => option.kind === kind);
      if (match) {
        return match.optionId;
      }
    }
    return options[0]?.optionId ?? '';
  }

  private async discoverConfigOptions(
    connection: ClientConnection,
  ): Promise<void> {
    try {
      const response = await connection.agent.request('session/new', {
        cwd: tmpdir(),
        mcpServers: [],
      });
      this.cachedConfigOptions = response.configOptions ?? [];

      try {
        await connection.agent.request('session/close', {
          sessionId: response.sessionId,
        });
      } catch {
        // ignore errors closing the discovery session
      }
    } catch (error) {
      this.logger.warn(
        `discover_config_options_failed: ${error instanceof Error ? error.message : 'Unknown error'}`,
      );
    }
  }

  async createSession(cwd: string, options?: AgentSessionOptions): Promise<void> {
    if (!this.connection) {
      throw new Error('Not connected. Call connect() first.');
    }

    this.stderrBuffer = '';

    let configOptions: SessionConfigOption[] | null | undefined;
    try {
      const session = await this.connection.agent
        .buildSession({ cwd, mcpServers: this.toAcpMcpServers(options?.mcpServers) })
        .start();
      this.activeSession = session;
      this.currentSessionId = session.sessionId;
      configOptions = session.newSessionResponse.configOptions;
    } catch (err) {
      throw this.buildTransportError(err, 'createSession');
    }

    await this.applySessionConfig(configOptions);
  }

  async loadSession(cwd: string, sessionId: string, options?: AgentSessionOptions): Promise<boolean> {
    if (!this.connection) {
      throw new Error('Not connected. Call connect() first.');
    }

    if (!this.loadSessionSupported) {
      this.logger.debug(`load_session_unsupported: ${sessionId}`);
      return false;
    }

    this.stderrBuffer = '';

    const connection = this.connection;
    let configOptions: SessionConfigOption[] | null | undefined;
    try {
      const response = await connection.agent.request('session/load', {
        sessionId,
        cwd,
        mcpServers: this.toAcpMcpServers(options?.mcpServers),
      });
      this.activeSession?.dispose();
      this.activeSession = new ResumedSession(sessionId, connection);
      this.currentSessionId = sessionId;
      configOptions = response.configOptions;
    } catch (error) {
      this.logger.warn(
        `load_session_failed (${sessionId}): ${error instanceof Error ? error.message : 'Unknown error'}`,
      );
      return false;
    }

    await this.applySessionConfig(configOptions);
    return true;
  }

  private async applySessionConfig(
    configOptions: SessionConfigOption[] | null | undefined,
  ): Promise<void> {
    if (configOptions) {
      this.cachedConfigOptions = configOptions;
    }

    for (const preset of this.sessionConfigPresets()) {
      try {
        await this.applyConfigOption(preset.category, preset.value);
      } catch (error) {
        this.logger.warn(
          `apply_session_preset_failed (${preset.category}): ${error instanceof Error ? error.message : 'Unknown error'}`,
        );
      }
    }

    if (this.preferredConfig.modelId || this.preferredConfig.effortId) {
      try {
        await this.setConfig(this.preferredConfig);
      } catch (error) {
        this.logger.warn(
          `apply_preferred_config_failed: ${error instanceof Error ? error.message : 'Unknown error'}`,
        );
      }
    }
  }

  async* prompt(text: string): AsyncGenerator<AgentUpdate> {
    if (!this.connection)
      throw new Error('Not connected. Call connect() first.');
    if (!this.activeSession)
      throw new Error('No active session. Call createSession() first.');

    this.stderrBuffer = '';
    this.lastAgentMessage = '';
    this._lastRoundUsage = undefined;
    this.demux.reset();

    const session = this.activeSession;

    this.logger.debug(`prompt_round_start: ${this.currentSessionId}`);

    let forced = false;
    let resolveForce!: () => void;
    const forcePromise = new Promise<void>((resolve) => {
      resolveForce = resolve;
    });
    this.forcePromptCompletion = () => {
      /* v8 ignore start */
      if (forced) return;
      /* v8 ignore stop */
      forced = true;
      resolveForce();
    };

    let thrownError: unknown = null;
    let finalBlock: AgentUpdate | null = null;

    try {
      const promptResponse = session.prompt(text);
      void promptResponse.catch(() => undefined);

      while (true) {
        const outcome = await Promise.race([
          session
            .nextUpdate()
            .then(message => ({ kind: 'message' as const, message })),
          forcePromise.then(() => ({ kind: 'forced' as const })),
        ]);

        if (outcome.kind === 'forced') {
          thrownError = new PromptCancelledError();
          break;
        }

        const { message } = outcome;
        if (message.kind === 'stop') {
          this._lastRoundUsage = this.toAgentUsage(message.response?.usage);
          this.logger.debug(
            `prompt_round_stop: ${this.currentSessionId} (reason=${message.stopReason})`,
          );
          this.logger.log(`[Stream Trace] Agent=${this.agentName}, Session=${this.currentSessionId}, Events=${this.demux.describeTrace()}`);
          this.logger.log(`[Stream Chunk Shapes] Agent=${this.agentName}, Session=${this.currentSessionId}, Shapes=${this.demux.describeChunkShapes()}`);
          if (message.stopReason === 'cancelled' || this.cancelPending) {
            thrownError = new PromptCancelledError();
          } else {
            finalBlock = this.buildFinalBlock();
          }
          break;
        }

        this.demux.handle(message.notification);
        this.lastAgentMessage = this.demux.lastAgentMessage;
      }
    } catch (err) {
      thrownError = err;
    } finally {
      this.resetStreamingState();
    }

    if (thrownError) {
      if (thrownError instanceof PromptCancelledError) {
        this.emitActivity({
          kind: 'cancelled',
          id: `cancelled:${this.cancelledSeq++}`,
        });
        throw thrownError;
      }
      throw this.buildTransportError(thrownError, 'prompt');
    }

    if (finalBlock) {
      yield finalBlock;
    }
  }

  async cancel(): Promise<void> {
    if (!this.connection || !this.currentSessionId || !this.forcePromptCompletion) {
      return;
    }

    this.cancelPending = true;


    this.cancelTimeoutHandle ??= setTimeout(
      () => this.escalateCancel(),
      CANCEL_ESCALATION_MS,
    );


    await this.sendCancelNotification(this.currentSessionId);
  }

  private escalateCancel(): void {
    this.cancelTimeoutHandle = null;
    /* v8 ignore start */
    if (!this.forcePromptCompletion || !this.currentSessionId) {
      return;
    }
    /* v8 ignore stop */

    const sessionId = this.currentSessionId;
    this.logger.warn(`cancel_escalation_abort: ${sessionId}`);

    if (this.steeringSupported) {
      void this.injectSteering(CANCEL_ABORT_PROMPT_TEXT);
    } else {
      void this.sendCancelNotification(sessionId);
    }

    this.cancelTimeoutHandle = setTimeout(
      () => this.forceCancel(sessionId),
      CANCEL_FORCE_GRACE_MS,
    );
  }

  private forceCancel(sessionId: string): void {
    this.cancelTimeoutHandle = null;
    /* v8 ignore start */
    if (!this.forcePromptCompletion) {
      return;
    }
    /* v8 ignore stop */
    this.logger.warn(`cancel_timeout_forced: ${sessionId}`);
    this.forcePromptCompletion();
    this.discardSessionAndTransport();
  }

  private async sendCancelNotification(sessionId: string): Promise<void> {
    /* v8 ignore start */
    if (!this.connection) return;
    /* v8 ignore stop */
    try {
      await this.connection.agent.notify('session/cancel', { sessionId });
    } catch (error) {
      this.logger.warn(
        `cancel_failed (${sessionId}): ${error instanceof Error ? error.message : 'Unknown error'}`,
      );
    }
  }

  async sendSteeringPrompt(text: string): Promise<SteeringOutcome> {
    if (!this.steeringSupported) {
      return 'unsupported';
    }
    return this.injectSteering(text);
  }

  /**
   * `promptRequired` leaves an idle agent idle, so a text sent between prompts is never delivered as a prompt of its
   * own and the caller keeps it for the next one.
   */
  private async injectSteering(text: string): Promise<SteeringOutcome> {
    if (!this.connection || !this.currentSessionId) {
      return 'not_running';
    }
    const sessionId = this.currentSessionId;
    this.logger.debug(`steering_inject_sent: ${sessionId}`);
    try {
      const response: unknown = await this.connection.agent.request(STEERING_METHOD, {
        sessionId,
        prompt: [{ type: 'text', text }],
        _meta: { steering: { idleBehavior: 'promptRequired' } },
      });
      const outcome = (response as { outcome?: string } | undefined)?.outcome;
      this.logger.debug(`steering_inject_resolved: ${sessionId} outcome=${outcome}`);
      if (outcome === STEERING_INJECTED_OUTCOME) {
        return 'injected';
      }
      return outcome === STEERING_PROMPT_REQUIRED_OUTCOME ? 'not_running' : 'failed';
    } catch (error) {
      this.logger.warn(
        `steering_inject_failed (${sessionId}): ${error instanceof Error ? error.message : 'Unknown error'}`,
      );
      return 'failed';
    }
  }

  async closeSession(): Promise<void> {
    if (!this.connection || !this.currentSessionId) {
      return;
    }

    const sessionId = this.currentSessionId;
    const session = this.activeSession;

    session?.dispose();
    this.activeSession = null;
    this.currentSessionId = undefined;

    try {
      await this.connection.agent.request('session/close', { sessionId });
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Unknown error';
      if (!this.isMethodNotFoundError(message)) {
        this.logger.warn(`close_session_failed (${sessionId}): ${message}`);
      }
    }
  }

  async disconnect(): Promise<void> {
    this.discardSessionAndTransport();
    this.cachedConfigOptions = [];
  }

  private discardSessionAndTransport(): void {
    this.activeSession?.dispose();
    this.activeSession = null;
    this.currentSessionId = undefined;
    this.releaseTransport();
  }

  private releaseTransport(): void {
    if (this.subprocess?.stderr && this.stderrListener) {
      this.subprocess.stderr.off('data', this.stderrListener);
    }
    if (this.subprocess && this.transportLostListener) {
      this.subprocess.off('exit', this.transportLostListener);
      this.subprocess.off('error', this.transportLostListener);
    }
    this.stderrListener = null;
    this.transportLostListener = null;
    this.stderrBuffer = '';

    this.subprocess?.kill();
    this.connection = null;
    this.subprocess = null;
  }

  getAvailableModels(): AgentModelState | null {
    const option = this.pickSelectOption(this.cachedConfigOptions, 'model');
    if (!option) return null;

    return {
      availableModels: this.flattenSelectOptions(option.options).map(opt =>
        this.mapModel(opt)),
      currentModelId: option.currentValue,
    };
  }

  async getAvailableEffortsForModel(
    modelId: string,
  ): Promise<AgentEffortState | null> {
    if (!this.connection) return null;

    let probeSessionId: string | null = null;
    try {
      const created = await this.connection.agent.request('session/new', {
        cwd: tmpdir(),
        mcpServers: [],
      });
      probeSessionId = created.sessionId;
      let options: SessionConfigOption[] = created.configOptions ?? [];

      const modelOption = this.pickSelectOption(options, 'model');
      if (modelOption && modelOption.currentValue !== modelId) {
        const response = await this.connection.agent.request(
          'session/set_config_option',
          {
            sessionId: probeSessionId,
            configId: modelOption.id,
            value: modelId,
          },
        );
        options = response.configOptions;
      }

      const effortOption = this.pickSelectOption(options, 'thought_level');
      if (!effortOption) return null;

      return {
        availableEfforts: this.flattenSelectOptions(effortOption.options).map(
          opt => ({
            effortId: opt.value,
            name: opt.name,
            description:
              opt.description && opt.description !== opt.name
                ? opt.description
                : undefined,
          }),
        ),
        currentEffortId: effortOption.currentValue,
      };
    } catch (err) {
      throw this.buildTransportError(err, 'getAvailableEffortsForModel');
    } finally {
      if (probeSessionId) {
        try {
          await this.connection.agent.request('session/close', {
            sessionId: probeSessionId,
          });
        } catch {
          // ignore errors closing the probe session
        }
      }
    }
  }

  async setConfig(config: AgentConfig): Promise<void> {
    this.preferredConfig = { ...this.preferredConfig, ...config };

    if (!this.connection || !this.currentSessionId) {
      return;
    }

    if (config.modelId !== undefined) {
      await this.applyConfigOption('model', config.modelId);
    }
    if (config.effortId !== undefined) {
      await this.applyConfigOption('thought_level', config.effortId);
    }
  }

  private async applyConfigOption(
    category: ConfigCategory,
    value: string,
  ): Promise<void> {
    /* v8 ignore start */
    if (!this.connection || !this.currentSessionId) return;
    /* v8 ignore stop */

    const option = this.pickSelectOption(this.cachedConfigOptions, category);
    if (!option) {
      this.logger.warn(`config_option_not_available: ${category}=${value}`);
      return;
    }

    if (option.currentValue === value) {
      return;
    }

    const exists = this.flattenSelectOptions(option.options).some(
      opt => opt.value === value,
    );
    if (!exists) {
      this.logger.warn(`config_option_value_unknown: ${category}=${value}`);
      return;
    }

    this.stderrBuffer = '';

    try {
      const response = await this.connection.agent.request(
        'session/set_config_option',
        {
          sessionId: this.currentSessionId,
          configId: option.id,
          value,
        },
      );
      this.cachedConfigOptions = response.configOptions;
    } catch (err) {
      throw this.buildTransportError(err, 'setConfig');
    }
  }

  private logNotice({ update }: SessionNotification): void {
    if (update.sessionUpdate === 'notice') {
      const detail = update.description ? `: ${update.description}` : '';
      this.logger.warn(`agent_notice (${update.severity}): ${update.title}${detail}`);
    }
  }

  private syncConfigOptions(notification: SessionNotification): void {
    if (notification.update.sessionUpdate === 'config_option_update') {
      this.cachedConfigOptions = notification.update.configOptions;
    }
  }

  onActivity(listener: (activity: AgentActivity) => void): () => void {
    this.activityListeners.add(listener);
    return () => {
      this.activityListeners.delete(listener);
    };
  }

  private resetStreamingState(): void {
    this.cancelPending = false;
    this.demux.reset();
    this.forcePromptCompletion = null;
    if (this.cancelTimeoutHandle) {
      clearTimeout(this.cancelTimeoutHandle);
      this.cancelTimeoutHandle = null;
    }
  }

  private emitActivity(activity: AgentActivity): void {
    for (const listener of this.activityListeners) {
      listener(activity);
    }
  }

  private buildFinalBlock(): AgentUpdate | null {
    const finalText = this.demux.takeFinalText();

    if (finalText.trim().length === 0) {
      return null;
    }

    this.lastAgentMessage = finalText.trim();
    return { kind: 'text', text: finalText };
  }

  private isAuthRequired(rawError: unknown, rawMessage: string): boolean {
    const code = (rawError as { code?: unknown } | null)?.code;
    return code === AUTH_REQUIRED_CODE && /authentication required/i.test(rawMessage);
  }

  protected buildTransportError(rawError: unknown, operation: string): Error {
    const rawMessage =
      rawError instanceof Error ? rawError.message : String(rawError);
    const stderr = this.stderrBuffer.trim();

    const lines = [
      `Error returned by the agent (${this.agentName}):`,
      rawMessage,
    ];

    if (stderr.length > 0) {
      lines.push('', stderr);
    }

    this.logger.error(`transport_error (${operation}): ${rawMessage}`);

    const error = this.isAuthRequired(rawError, rawMessage)
      ? new AgentAuthRequiredError(this.agentName, lines.join('\n'))
      : new Error(lines.join('\n'));
    if (rawError instanceof Error) {
      error.cause = rawError;
    }
    return error;
  }

  private pickSelectOption(
    options: readonly SessionConfigOption[],
    key: ConfigCategory,
  ): SessionConfigOptionSelect | null {
    const match = options.find(
      (option): option is SessionConfigOptionSelect =>
        option.type === 'select'
        && (option.id === key || option.category === key),
    );
    return match ?? null;
  }

  /** The value identifies an option, and some agents list one twice (Copilot repeats `auto`): the first is kept. */
  private flattenSelectOptions(
    options: SessionConfigSelectOptions,
  ): readonly SessionConfigSelectOption[] {
    const flat = options.flatMap(item => ('value' in item ? [item] : item.options));
    return flat.filter((option, index) => flat.findIndex(other => other.value === option.value) === index);
  }

  private isMethodNotFoundError(message: string): boolean {
    return message.includes('Method not found');
  }

  private toAgentUsage(
    usage: Usage | null | undefined,
  ): AgentUsage | undefined {
    if (!usage) return undefined;
    return {
      totalTokens: usage.totalTokens,
      inputTokens: usage.inputTokens,
      outputTokens: usage.outputTokens,
      thoughtTokens: usage.thoughtTokens ?? undefined,
      cachedReadTokens: usage.cachedReadTokens ?? undefined,
      cachedWriteTokens: usage.cachedWriteTokens ?? undefined,
    };
  }
}
