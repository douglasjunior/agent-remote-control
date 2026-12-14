import type { MessageArguments } from '@agent-remote-control/protocol/message-text';
import { type MessageCode, messageOf, type SERVER_MESSAGES } from '@agent-remote-control/protocol/server-message';
import { posix, win32 } from 'node:path';
import { z } from 'zod';

import type { PreviewService, ProjectPreview } from '../models/project-preview.model.js';


export const MAX_SETUP_STEPS = 8;
export const MAX_PREVIEW_SERVICES = 8;
export const MAX_COMMAND_LENGTH = 500;
const MAX_FOLDER_LENGTH = 200;

/** The token of a service's command that the port it is given replaces. */
export const OWN_PORT_TOKEN = '{port}';
const PORT_REFERENCE = /\{port:([^}]*)\}/g;
const NAME_PATTERN = /^[a-z][a-z0-9-]{0,31}$/;

function isInsideProject(path: string): boolean {
  return !posix.isAbsolute(path) && !win32.isAbsolute(path) && !path.split(/[\\/]/).includes('..');
}

const nameSchema = z.string().trim().regex(NAME_PATTERN, 'A name is lower case letters, digits and dashes, starting with a letter (at most 32)');
/**
 * Adds an issue whose params carry the code and parameters of its message, which `previewIssues` reads back so the
 * person is told it in their language.
 */
function addCodedIssue<Code extends MessageCode>(context: z.RefinementCtx, path: readonly (string | number)[], code: Code, ...args: MessageArguments<typeof SERVER_MESSAGES, Code>): void {
  const coded = messageOf(code, ...args);
  context.addIssue({ code: 'custom', message: coded.text, path: [...path], params: { code: coded.code, ...(coded.params && { params: coded.params }) } });
}

const commandSchema = z.string().trim().superRefine((command, context) => {
  if (command === '') {
    addCodedIssue(context, [], 'projectPreview.commandRequired');
  } else if (command.length > MAX_COMMAND_LENGTH) {
    addCodedIssue(context, [], 'projectPreview.commandTooLong', { max: MAX_COMMAND_LENGTH });
  }
});
const folderSchema = z.string().trim().min(1).max(MAX_FOLDER_LENGTH).refine(isInsideProject, 'A folder must be inside the project');

const setupStepSchema = z.object({
  name: nameSchema,
  command: commandSchema,
  directory: folderSchema.nullable(),
});

const serviceSchema = z.object({
  name: nameSchema,
  command: commandSchema,
  directory: folderSchema.nullable(),
  web: z.boolean(),
  dependsOn: z.array(nameSchema).max(MAX_PREVIEW_SERVICES - 1),
  cleanupCommand: commandSchema.nullable(),
  prepareCommand: commandSchema.nullable(),
  buildCommand: commandSchema.nullable(),
  outputDir: folderSchema.nullable(),
});

/** Whether the command takes the port the preview picks for it. */
export function usesOwnPort(command: string): boolean {
  return command.includes(OWN_PORT_TOKEN);
}

/** The command with `{port}` and every `{port:<name>}` of a service in `servicePorts` replaced by its port. */
export function withPorts(command: string, port: number | null, servicePorts: Readonly<Record<string, number>>): string {
  const own = port === null ? command : command.replaceAll(OWN_PORT_TOKEN, String(port));
  return own.replace(PORT_REFERENCE, (token, name: string) => (name in servicePorts ? String(servicePorts[name]) : token));
}

/** The services whose port the command names with `{port:<name>}`. */
export function portReferences(command: string): readonly string[] {
  return [...command.matchAll(PORT_REFERENCE)].map(match => match[1]);
}

/**
 * A project's preview as an agent records it and as it is stored: names unique, dependencies known and without a
 * cycle, a web service listening on its own `{port}`, a cleanup command without any port, a prepare command without
 * `{port}`, a `{port:<name>}` only for a dependency that takes a port, and a build only for a web service, with no port
 * token.
 */
export const projectPreviewSchema = z.object({
  setup: z.array(setupStepSchema).max(MAX_SETUP_STEPS),
  services: z.array(serviceSchema).min(1).max(MAX_PREVIEW_SERVICES),
}).superRefine((preview, context) => {
  preview.setup.forEach((step, index) => {
    if (preview.setup.findIndex(other => other.name === step.name) < index) {
      addCodedIssue(context, ['setup', index, 'name'], 'projectPreview.duplicateStepName');
    }
  });
  const services = new Map(preview.services.map(service => [service.name, service]));
  preview.services.forEach((service, index) => {
    const at = (field: string) => ['services', index, field];
    if (preview.services.findIndex(other => other.name === service.name) < index) {
      addCodedIssue(context, at('name'), 'projectPreview.duplicateServiceName');
    }
    if (service.web && !usesOwnPort(service.command)) {
      addCodedIssue(context, at('command'), 'projectPreview.webNeedsPort', { service: service.name });
    }
    if (service.cleanupCommand !== null && (usesOwnPort(service.cleanupCommand) || portReferences(service.cleanupCommand).length > 0)) {
      addCodedIssue(context, at('cleanupCommand'), 'projectPreview.cleanupTakesNoPort', { service: service.name });
    }
    if (service.prepareCommand !== null && usesOwnPort(service.prepareCommand)) {
      addCodedIssue(context, at('prepareCommand'), 'projectPreview.prepareTakesNoPort', { service: service.name });
    }
    if (!service.web && (service.buildCommand !== null || service.outputDir !== null)) {
      addCodedIssue(context, at('buildCommand'), 'projectPreview.buildOnlyForWeb', { service: service.name });
    }
    if (service.buildCommand !== null && (usesOwnPort(service.buildCommand) || portReferences(service.buildCommand).length > 0)) {
      addCodedIssue(context, at('buildCommand'), 'projectPreview.buildTakesNoPort', { service: service.name });
    }
    for (const dependency of service.dependsOn) {
      if (!services.has(dependency)) {
        addCodedIssue(context, at('dependsOn'), 'projectPreview.unknownDependency', { service: service.name, dependency });
      }
    }
    for (const [field, command] of [['command', service.command], ['prepareCommand', service.prepareCommand ?? '']] as const) {
      for (const reference of new Set(portReferences(command))) {
        const target = services.get(reference);
        if (!service.dependsOn.includes(reference) || target === undefined || !usesOwnPort(target.command)) {
          addCodedIssue(context, at(field), 'projectPreview.badPortReference', { service: service.name, reference });
        }
      }
    }
  });
  const cycle = preview.services.findIndex(service => reachesItself(service.name, services));
  if (cycle !== -1) {
    addCodedIssue(context, ['services', cycle, 'dependsOn'], 'projectPreview.cycle', { service: preview.services[cycle].name });
  }
});

function reachesItself(name: string, services: ReadonlyMap<string, { readonly dependsOn: readonly string[] }>): boolean {
  const seen = new Set<string>();
  const pending = [...services.get(name)?.dependsOn ?? []];
  while (pending.length > 0) {
    const next = pending.pop()!;
    if (next === name) {
      return true;
    }
    if (!seen.has(next)) {
      seen.add(next);
      pending.push(...services.get(next)?.dependsOn ?? []);
    }
  }
  return false;
}

/**
 * The services a preview of `name` runs, each after its dependencies: `name`'s dependencies first, depth first, then
 * `name`. The preview is valid (`projectPreviewSchema`), so there is no cycle to guard against.
 */
export function startOrder(preview: ProjectPreview, name: string): readonly PreviewService[] {
  const services = new Map(preview.services.map(service => [service.name, service]));
  const ordered: PreviewService[] = [];
  const visit = (current: string) => {
    const service = services.get(current);
    if (service === undefined || ordered.includes(service)) {
      return;
    }
    service.dependsOn.forEach(visit);
    ordered.push(service);
  };
  visit(name);
  return ordered;
}

/** The services a person can open as a preview. */
export function webServices(preview: ProjectPreview): readonly PreviewService[] {
  return preview.services.filter(service => service.web);
}
