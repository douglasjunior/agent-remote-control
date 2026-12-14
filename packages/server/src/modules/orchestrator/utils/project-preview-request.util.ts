import type { PreviewService, PreviewSetupStep, ProjectPreview } from '../../projects/models/project-preview.model.js';

import { isNoneValue } from './artifact-reference.util.js';


/** Reads one field of a setup step or a service, as a tag attribute (a string) or a tool argument (any JSON value). */
export type PreviewEntryReader = (key: string) => unknown;

export type PreviewEntryFail = { readonly fail: string };

export const PREVIEW_SETUP_KEYS: readonly string[] = ['name', 'command', 'directory'];
export const PREVIEW_SERVICE_KEYS: readonly string[] = ['name', 'command', 'directory', 'web', 'depends_on', 'cleanup_command', 'prepare_command', 'build_command', 'output_dir'];

/**
 * The preview an agent records, as written: the fields read with their types, a missing optional field as its default
 * (the project folder, no page, no dependency, no preparation, no build). Whether it holds together is for
 * `projectPreviewSchema` to say.
 */
export function readProjectPreview(setup: readonly PreviewEntryReader[], services: readonly PreviewEntryReader[]): ProjectPreview | PreviewEntryFail {
  try {
    return {
      setup: setup.map((read, index) => readSetupStep(read, `setup step ${index + 1}`)),
      services: services.map((read, index) => readService(read, `service ${index + 1}`)),
    };
  } catch (error) {
    return { fail: (error as Error).message };
  }
}

function readSetupStep(read: PreviewEntryReader, label: string): PreviewSetupStep {
  return {
    name: text(read, 'name', label) ?? missing('name', label),
    command: text(read, 'command', label) ?? missing('command', label),
    directory: folder(read, 'directory', label),
  };
}

function readService(read: PreviewEntryReader, label: string): PreviewService {
  const name = text(read, 'name', label) ?? missing('name', label);
  const service = `service "${name}"`;
  return {
    name,
    command: text(read, 'command', service) ?? missing('command', service),
    directory: folder(read, 'directory', service),
    web: flag(read, 'web', service),
    dependsOn: list(read, 'depends_on', service),
    cleanupCommand: text(read, 'cleanup_command', service) ?? null,
    prepareCommand: text(read, 'prepare_command', service) ?? null,
    buildCommand: text(read, 'build_command', service) ?? null,
    outputDir: text(read, 'output_dir', service) ?? null,
  };
}

function missing(key: string, label: string): never {
  throw new Error(`The ${label} needs a ${key}.`);
}

/** A trimmed string, `undefined` when absent, empty or "none". */
function text(read: PreviewEntryReader, key: string, label: string): string | undefined {
  const value = read(key);
  if (value === undefined || value === null) {
    return undefined;
  }
  if (typeof value !== 'string') {
    throw new Error(`The ${key} of the ${label} is a string.`);
  }
  const trimmed = value.trim();
  return trimmed === '' || isNoneValue(trimmed) ? undefined : trimmed;
}

/** A folder inside the project; the project folder itself (absent, "none" or ".") is `null`. */
function folder(read: PreviewEntryReader, key: string, label: string): string | null {
  const value = text(read, key, label);
  return value === undefined || value === '.' ? null : value;
}

function flag(read: PreviewEntryReader, key: string, label: string): boolean {
  const value = read(key);
  if (value === undefined || value === null || value === false || value === 'false') {
    return false;
  }
  if (value === true || value === 'true') {
    return true;
  }
  throw new Error(`The ${key} of the ${label} is true or false.`);
}

/** An array of names or a comma-separated string of them. */
function list(read: PreviewEntryReader, key: string, label: string): readonly string[] {
  const value = read(key);
  if (value === undefined || value === null) {
    return [];
  }
  const items = typeof value === 'string' ? value.split(',') : value;
  if (!Array.isArray(items) || items.some(item => typeof item !== 'string')) {
    throw new Error(`The ${key} of the ${label} is a list of service names.`);
  }
  return (items as string[]).map(item => item.trim()).filter(item => item !== '' && !isNoneValue(item));
}

/**
 * The input of `project_set_preview` that records `preview` of `project` unchanged at `revision`: snake_case fields,
 * as `readProjectPreview` reads them back, a field at its default left out.
 */
export function previewAsRequest(project: string, revision: string, preview: ProjectPreview): Record<string, unknown> {
  const folder = (directory: string | null) => directory === null ? {} : { directory };
  return {
    project,
    revision,
    setup: preview.setup.map(({ name, command, directory }) => ({ name, command, ...folder(directory) })),
    services: preview.services.map(service => ({
      name: service.name,
      command: service.command,
      ...folder(service.directory),
      ...(service.web && { web: true }),
      ...(service.dependsOn.length > 0 && { depends_on: [...service.dependsOn] }),
      ...(service.cleanupCommand !== null && { cleanup_command: service.cleanupCommand }),
      ...(service.prepareCommand !== null && { prepare_command: service.prepareCommand }),
      ...(service.buildCommand !== null && { build_command: service.buildCommand }),
      ...(service.outputDir !== null && { output_dir: service.outputDir }),
    })),
  };
}
