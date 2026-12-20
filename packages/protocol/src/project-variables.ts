import { z } from 'zod';

import { codedFieldsShape, renderMessage, type MessageParams } from './message-text.js';
import { previewNameSchema } from './preview.js';
import { SERVER_MESSAGES } from './server-message.js';


export const MAX_VARIABLE_KEY_LENGTH = 128;
export const MAX_VARIABLE_VALUE_BYTES = 16 * 1024;
export const MAX_VARIABLES_PER_SERVICE = 64;
/** The most a `project.variables.save` may weigh as it travels, in UTF-8 bytes of its JSON. */
export const MAX_VARIABLES_SAVE_BYTES = 192 * 1024;
/** Keys ARC sets itself on every service process; compared ignoring case. */
export const RESERVED_VARIABLE_KEYS = ['PORT', 'HOST', 'BROWSER', 'FORCE_COLOR', 'NO_COLOR', 'PWD'] as const;
export const RESERVED_VARIABLE_PREFIX = 'ARC_';

const KEY_PATTERN = new RegExp(`^[A-Za-z_][A-Za-z0-9_]{0,${MAX_VARIABLE_KEY_LENGTH - 1}}$`);
const BYTES_PER_KIB = 1024;
const TAB = 0x09;
const LINE_FEED = 0x0a;
const CARRIAGE_RETURN = 0x0d;
const LAST_C0_CONTROL = 0x1f;

/** An environment variable of a service: a key and its value, as the person typed them. */
export const projectVariableSchema = z.object({ key: z.string(), value: z.string() });
export type ProjectVariable = z.infer<typeof projectVariableSchema>;

/** The variables of one service of a project's recorded preview. */
export const serviceVariablesSchema = z.object({ service: previewNameSchema, variables: z.array(projectVariableSchema) });
export type ServiceVariables = z.infer<typeof serviceVariablesSchema>;

/** The keys of one service with whether each has a value, which is all an agent sees. */
export const serviceVariableKeysSchema = z.object({
  service: previewNameSchema,
  keys: z.array(z.object({ key: z.string(), hasValue: z.boolean() })),
});
export type ServiceVariableKeys = z.infer<typeof serviceVariableKeysSchema>;

/** A rule a save breaks: the path of the field in the command (`services.0.variables.1.key`), why, and the code to translate. */
export const projectVariableIssueSchema = z.object({
  path: z.array(z.union([z.string(), z.number()])),
  reason: z.string(),
  ...codedFieldsShape,
});
export type ProjectVariableIssue = z.infer<typeof projectVariableIssueSchema>;

type KeyProblem = 'projectVariables.invalidKey' | 'projectVariables.reservedKey';
type ValueProblem = 'projectVariables.controlCharacter' | 'projectVariables.valueTooLong';

function foldKey(key: string): string {
  return key.replace(/[A-Z]/g, letter => letter.toLowerCase());
}

/** What is wrong with a key, or `null` when a service may hold it. */
export function variableKeyProblem(key: string): KeyProblem | null {
  if (!KEY_PATTERN.test(key)) {
    return 'projectVariables.invalidKey';
  }
  const folded = foldKey(key);
  const reserved = RESERVED_VARIABLE_KEYS.some(name => foldKey(name) === folded) || folded.startsWith(foldKey(RESERVED_VARIABLE_PREFIX));
  return reserved ? 'projectVariables.reservedKey' : null;
}

/** The parameters of the message of a key's problem: the key, cut to the longest a key may be, and that limit. */
export function variableKeyProblemParams(key: string): { readonly key: string; readonly max: number } {
  return { key: key.slice(0, MAX_VARIABLE_KEY_LENGTH), max: MAX_VARIABLE_KEY_LENGTH };
}

/** Whether a variable holds a value, which an empty one does not. */
export function hasValue(value: string): boolean {
  return value !== '';
}

function hasControlCharacter(value: string): boolean {
  for (let index = 0; index < value.length; index += 1) {
    const code = value.charCodeAt(index);
    if (code <= LAST_C0_CONTROL && code !== TAB && code !== LINE_FEED && code !== CARRIAGE_RETURN) {
      return true;
    }
  }
  return false;
}

function utf8Bytes(text: string): number {
  return new TextEncoder().encode(text).length;
}

/** What is wrong with a value, or `null` when a process may receive it. */
export function variableValueProblem(value: string): ValueProblem | null {
  if (hasControlCharacter(value)) {
    return 'projectVariables.controlCharacter';
  }
  return utf8Bytes(value) > MAX_VARIABLE_VALUE_BYTES ? 'projectVariables.valueTooLong' : null;
}

function issueOf(path: ProjectVariableIssue['path'], code: keyof typeof SERVER_MESSAGES, params?: MessageParams): ProjectVariableIssue {
  return { path, reason: renderMessage(SERVER_MESSAGES[code], params), code, ...(params && { params }) };
}

/** Every rule the variables of the services break, each on the field that breaks it. */
export function variableIssues(services: readonly ServiceVariables[]): ProjectVariableIssue[] {
  const issues: ProjectVariableIssue[] = [];
  services.forEach((service, serviceIndex) => {
    if (service.variables.length > MAX_VARIABLES_PER_SERVICE) {
      issues.push(issueOf(['services', serviceIndex], 'projectVariables.tooManyKeys', { max: MAX_VARIABLES_PER_SERVICE }));
    }
    const seen = new Set<string>();
    service.variables.forEach(({ key, value }, variableIndex) => {
      const keyPath = ['services', serviceIndex, 'variables', variableIndex, 'key'];
      const keyProblem = variableKeyProblem(key);
      if (keyProblem !== null) {
        issues.push(issueOf(keyPath, keyProblem, variableKeyProblemParams(key)));
      } else if (seen.has(foldKey(key))) {
        issues.push(issueOf(keyPath, 'projectVariables.duplicateKey', { key }));
      }
      seen.add(foldKey(key));
      const valueProblem = variableValueProblem(value);
      if (valueProblem === 'projectVariables.valueTooLong') {
        issues.push(issueOf(['services', serviceIndex, 'variables', variableIndex, 'value'], valueProblem, { max: MAX_VARIABLE_VALUE_BYTES }));
      } else if (valueProblem !== null) {
        issues.push(issueOf(['services', serviceIndex, 'variables', variableIndex, 'value'], valueProblem));
      }
    });
  });
  return issues;
}

/** The UTF-8 bytes of a command as it is sent, its type, request id and envelope included. */
export function saveCommandBytes(command: object): number {
  return utf8Bytes(JSON.stringify(command));
}

/** The issue of a save that weighs more than the limit, or `null` when it fits. */
export function saveTooLargeIssue(bytes: number): ProjectVariableIssue | null {
  return bytes > MAX_VARIABLES_SAVE_BYTES ? issueOf([], 'projectVariables.saveTooLarge', { max: MAX_VARIABLES_SAVE_BYTES / BYTES_PER_KIB }) : null;
}

/** Orders keys the way SQLite `NOCASE` does: ASCII letters folded, then by character code. */
export function compareVariableKeys(a: string, b: string): number {
  const left = foldKey(a);
  const right = foldKey(b);
  if (left === right) {
    return 0;
  }
  return left < right ? -1 : 1;
}
