export const PROGRESS_SAVE_MIN_MS = 650;

export async function awaitMinimumFeedbackDelay(
  startedAtMs: number,
  minDurationMs = PROGRESS_SAVE_MIN_MS,
): Promise<void> {
  const remaining = minDurationMs - (Date.now() - startedAtMs);
  if (remaining > 0) {
    await new Promise<void>((resolve) => setTimeout(resolve, remaining));
  }
}

export async function withMinimumFeedbackDelay<T>(
  task: () => Promise<T>,
  minDurationMs = PROGRESS_SAVE_MIN_MS,
): Promise<T> {
  const startedAtMs = Date.now();
  const result = await task();
  await awaitMinimumFeedbackDelay(startedAtMs, minDurationMs);
  return result;
}
