/** Whether the error says that waiting cannot fix it (`PermanentAgentError`), by what it declares so any error can. */
export function isPermanentFailure(error: unknown): boolean {
  return error instanceof Error && (error as { permanent?: unknown }).permanent === true;
}
