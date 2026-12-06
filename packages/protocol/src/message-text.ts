import { z } from 'zod';


/** The values a message fills its `{{placeholders}}` with. */
export type MessageParams = Readonly<Record<string, string | number>>;

export const messageParamsSchema = z.record(z.string(), z.union([z.string(), z.number()]));

/**
 * The fields that sit next to the English text of a server message: the web app translates `code` with `params` and
 * shows the English text when it does not know the code or the message has none.
 */
export const codedFieldsShape = {
  code: z.string().optional(),
  params: messageParamsSchema.optional(),
};

type Placeholders<Template extends string> = Template extends `${string}{{${infer Name}}}${infer Rest}` ? Name | Placeholders<Rest> : never;

/**
 * The arguments a catalog entry takes after its code: none, or the object holding every placeholder. Other values may
 * travel along (`detailCode` names the message that `detail` states, with its own parameters beside it).
 */
export type MessageArguments<Catalog extends Readonly<Record<string, string>>, Code extends keyof Catalog> =
  [Placeholders<Catalog[Code] & string>] extends [never] ? [] : [params: Readonly<Record<Placeholders<Catalog[Code] & string>, string | number>> & Readonly<Record<string, string | number>>];

/** Fills the `{{placeholders}}` of an English template. */
export function renderMessage(template: string, params: MessageParams = {}): string {
  return template.replace(/\{\{(\w+)\}\}/g, (_match, name: string) => String(params[name] ?? ''));
}

/** A message the server wrote: its English text and, for the web app to translate, its code and parameters. */
export type CodedText<Code extends string = string> = {
  readonly text: string;
  readonly code: Code;
  readonly params?: MessageParams;
};

/** The code and parameters of a coded message without its text, as events, results and entries carry them. */
export type CodedFields<Code extends string = string> = {
  readonly code?: Code;
  readonly params?: MessageParams;
};

export function codedText<Catalog extends Readonly<Record<string, string>>, Code extends keyof Catalog & string>(
  catalog: Catalog,
  code: Code,
  ...[params]: MessageArguments<Catalog, Code>
): CodedText<Code> {
  return { text: renderMessage(catalog[code]!, params), code, ...(params && { params }) };
}
