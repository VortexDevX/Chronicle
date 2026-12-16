import { after } from "next/server";

/**
 * Schedules work to run after the HTTP response is sent in Next.js serverless.
 * Falls back to inline `await task()` outside a Next.js request scope (e.g. Vitest).
 */
export async function runAfterResponse(task: () => Promise<void>): Promise<void> {
  try {
    after(async () => {
      try {
        await task();
      } catch {
        // Callers handle and log their own errors inside task().
      }
    });
  } catch {
    await task();
  }
}
