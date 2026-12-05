import { z } from 'zod';


/** What speech recognition is made of: the whisper.cpp and ffmpeg executables, the model and, on Apple Silicon, the model's Core ML encoder. */
export const speechPartSchema = z.enum(['tools', 'model', 'encoder']);
export type SpeechPart = z.infer<typeof speechPartSchema>;

export const speechMissingPartSchema = z.object({
  part: speechPartSchema,
  /** The download size; `0` when `available` is false. */
  bytes: z.number().int().nonnegative(),
  /** False when this system has nothing to download for the part ("not offered for this system yet"). */
  available: z.boolean(),
});
export type SpeechMissingPart = z.infer<typeof speechMissingPartSchema>;

export const speechSetupStateSchema = z.discriminatedUnion('state', [
  z.object({ state: z.literal('ready') }),
  /** `STT_PROVIDER` is `none`: voice messages stay attachments. */
  z.object({ state: z.literal('disabled') }),
  z.object({ state: z.literal('missing'), parts: z.array(speechMissingPartSchema).readonly(), bytes: z.number().int().nonnegative() }),
  z.object({ state: z.literal('installing'), part: speechPartSchema, progress: z.number().min(0).max(1) }),
  z.object({ state: z.literal('failed'), reason: z.string() }),
]);
export type SpeechSetupState = z.infer<typeof speechSetupStateSchema>;

export const speechModelOptionSchema = z.object({
  name: z.string(),
  /** The model download, without its Core ML encoder. */
  bytes: z.number().int().positive(),
  recommended: z.boolean(),
});
export type SpeechModelOption = z.infer<typeof speechModelOptionSchema>;
