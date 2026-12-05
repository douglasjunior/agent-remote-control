import { isNoneValue } from './artifact-reference.util.js';


export type ProjectCommandFields = {
  readonly setupCommand?: string | null;
  readonly devCommand?: string | null;
  readonly buildCommand?: string | null;
  readonly outputDir?: string | null;
  readonly workingDir?: string | null;
};

const COMMAND_KEYS = [
  ['setup_command', 'setupCommand'],
  ['dev_command', 'devCommand'],
  ['build_command', 'buildCommand'],
  ['output_dir', 'outputDir'],
  ['working_dir', 'workingDir'],
] as const;

export function readProjectCommandFields(read: (key: string) => string | undefined): ProjectCommandFields {
  const fields: { -readonly [K in keyof ProjectCommandFields]: ProjectCommandFields[K] } = {};
  for (const [wireKey, fieldKey] of COMMAND_KEYS) {
    const raw = read(wireKey);
    if (raw !== undefined) {
      fields[fieldKey] = isNoneValue(raw) ? null : raw.trim();
    }
  }
  return fields;
}
