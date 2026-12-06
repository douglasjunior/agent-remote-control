import { z } from 'zod';

import { codedFieldsShape } from './message-text.js';


/**
 * What speech recognition is made of: the whisper.cpp and ffmpeg executables, the model and, on Apple Silicon, the
 * model's Core ML encoder. `cuda` is the optional NVIDIA GPU backend, installed only when asked for.
 */
export const speechPartSchema = z.enum(['tools', 'model', 'encoder', 'cuda']);
export type SpeechPart = z.infer<typeof speechPartSchema>;

/** A part being installed, or the warm-up transcription that ends the setup. */
export const speechStepSchema = z.enum([...speechPartSchema.options, 'warmup']);
export type SpeechStep = z.infer<typeof speechStepSchema>;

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
  z.object({ state: z.literal('installing'), part: speechStepSchema, progress: z.number().min(0).max(1) }),
  z.object({ state: z.literal('failed'), reason: z.string(), ...codedFieldsShape }),
]);
export type SpeechSetupState = z.infer<typeof speechSetupStateSchema>;

export const speechModelOptionSchema = z.object({
  name: z.string(),
  /** The model download, without its Core ML encoder. */
  bytes: z.number().int().positive(),
  recommended: z.boolean(),
});
export type SpeechModelOption = z.infer<typeof speechModelOptionSchema>;

/** The device whisper.cpp ran the warm-up transcription on; `memoryMb` is the GPU's memory when whisper.cpp said it. */
export const speechDeviceSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('cpu') }),
  z.object({ kind: z.literal('vulkan'), name: z.string(), memoryMb: z.number().int().positive().optional() }),
  z.object({ kind: z.literal('cuda'), name: z.string(), memoryMb: z.number().int().positive().optional() }),
  z.object({ kind: z.literal('metal') }),
  z.object({ kind: z.literal('coreml') }),
]);
export type SpeechDevice = z.infer<typeof speechDeviceSchema>;

/** The NVIDIA GPU backend: `offered` while an NVIDIA GPU is there and the backend is not, with its download size. */
export const speechCudaSchema = z.object({
  state: z.enum(['unavailable', 'offered', 'installed']),
  bytes: z.number().int().nonnegative(),
});
export type SpeechCuda = z.infer<typeof speechCudaSchema>;
