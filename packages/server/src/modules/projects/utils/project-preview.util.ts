import { posix, win32 } from 'node:path';
import { z } from 'zod';

import type { PreviewService, ProjectPreview } from '../models/project-preview.model.js';


export const MAX_SETUP_STEPS = 8;
export const MAX_PREVIEW_SERVICES = 8;
const MAX_COMMAND_LENGTH = 500;
const MAX_FOLDER_LENGTH = 200;

/** The token of a service's command that the port it is given replaces. */
export const OWN_PORT_TOKEN = '{port}';
const PORT_REFERENCE = /\{port:([^}]*)\}/g;
const NAME_PATTERN = /^[a-z][a-z0-9-]{0,31}$/;

function isInsideProject(path: string): boolean {
  return !posix.isAbsolute(path) && !win32.isAbsolute(path) && !path.split(/[\\/]/).includes('..');
}

const nameSchema = z.string().trim().regex(NAME_PATTERN, 'A name is lower case letters, digits and dashes, starting with a letter (at most 32)');
const commandSchema = z.string().trim().min(1).max(MAX_COMMAND_LENGTH);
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
  readyPort: z.number().int().min(1).max(65_535).nullable(),
  prepareCommand: commandSchema.nullable(),
  buildCommand: commandSchema.nullable(),
  outputDir: folderSchema.nullable(),
});

/** Whether the command takes the port the preview picks for it. */
export function usesOwnPort(command: string): boolean {
  return command.includes(OWN_PORT_TOKEN);
}

/** The services whose port the command names with `{port:<name>}`. */
export function portReferences(command: string): readonly string[] {
  return [...command.matchAll(PORT_REFERENCE)].map(match => match[1]);
}

/**
 * A project's preview as an agent records it and as it is stored: names unique, dependencies known and without a
 * cycle, a web service listening on its own `{port}`, a fixed `readyPort` only for a service without one, a prepare
 * command without `{port}`, a `{port:<name>}` only for a dependency that takes a port, and a build only for a web
 * service, with no port token.
 */
export const projectPreviewSchema = z.object({
  setup: z.array(setupStepSchema).max(MAX_SETUP_STEPS),
  services: z.array(serviceSchema).min(1).max(MAX_PREVIEW_SERVICES),
}).superRefine((preview, context) => {
  const issue = (message: string) => context.addIssue({ code: 'custom', message });
  const setupNames = preview.setup.map(step => step.name);
  if (new Set(setupNames).size !== setupNames.length) {
    issue('Two setup steps have the same name');
  }
  const services = new Map(preview.services.map(service => [service.name, service]));
  if (services.size !== preview.services.length) {
    issue('Two services have the same name');
  }
  for (const service of preview.services) {
    const ownPort = usesOwnPort(service.command);
    if (service.web && !ownPort) {
      issue(`Service "${service.name}" shows a page, so its command must listen on ${OWN_PORT_TOKEN}`);
    }
    if (ownPort && service.readyPort !== null) {
      issue(`Service "${service.name}" listens on ${OWN_PORT_TOKEN}, so it takes no ready port`);
    }
    if (service.prepareCommand !== null && usesOwnPort(service.prepareCommand)) {
      issue(`Service "${service.name}" prepares before it listens, so its prepare command takes no ${OWN_PORT_TOKEN}`);
    }
    if (!service.web && (service.buildCommand !== null || service.outputDir !== null)) {
      issue(`Service "${service.name}" shows no page, so it has no build`);
    }
    if (service.buildCommand !== null && (usesOwnPort(service.buildCommand) || portReferences(service.buildCommand).length > 0)) {
      issue(`Service "${service.name}" builds without a port, so its build command takes no ${OWN_PORT_TOKEN} or {port:<name>}`);
    }
    for (const dependency of service.dependsOn) {
      if (!services.has(dependency)) {
        issue(`Service "${service.name}" depends on "${dependency}", which is not a service`);
      }
    }
    for (const reference of new Set([...portReferences(service.command), ...portReferences(service.prepareCommand ?? '')])) {
      const target = services.get(reference);
      if (!service.dependsOn.includes(reference) || target === undefined || !usesOwnPort(target.command)) {
        issue(`Service "${service.name}" names {port:${reference}}, which must be a dependency that listens on ${OWN_PORT_TOKEN}`);
      }
    }
  }
  const cycle = preview.services.find(service => reachesItself(service.name, services));
  if (cycle !== undefined) {
    issue(`Service "${cycle.name}" depends on itself through its dependencies`);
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
