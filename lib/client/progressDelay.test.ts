import { afterEach, describe, expect, it, vi } from "vitest";
import {
  awaitMinimumFeedbackDelay,
  PROGRESS_SAVE_MIN_MS,
  withMinimumFeedbackDelay,
} from "./progressDelay";

describe("awaitMinimumFeedbackDelay", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("waits the remaining time until the minimum feedback duration elapses", async () => {
    vi.useFakeTimers();
    const startedAt = Date.now();
    vi.advanceTimersByTime(150);

    let done = false;
    const promise = awaitMinimumFeedbackDelay(startedAt).then(() => {
      done = true;
    });

    await Promise.resolve();
    expect(done).toBe(false);

    await vi.advanceTimersByTimeAsync(PROGRESS_SAVE_MIN_MS - 151);
    expect(done).toBe(false);

    await vi.advanceTimersByTimeAsync(1);
    await promise;
    expect(done).toBe(true);
  });

  it("resolves immediately when the save already met the minimum duration", async () => {
    const startedAt = Date.now() - (PROGRESS_SAVE_MIN_MS + 50);
    await expect(awaitMinimumFeedbackDelay(startedAt)).resolves.toBeUndefined();
  });

  it("delays resolved tasks cleanly and fails fast on rejection", async () => {
    vi.useFakeTimers();
    let settled = false;
    const okPromise = withMinimumFeedbackDelay(async () => "saved").then((value) => {
      settled = true;
      return value;
    });

    await Promise.resolve();
    expect(settled).toBe(false);

    await vi.advanceTimersByTimeAsync(PROGRESS_SAVE_MIN_MS);
    await expect(okPromise).resolves.toBe("saved");

    await expect(
      withMinimumFeedbackDelay(async () => {
        throw new Error("save failed");
      }),
    ).rejects.toThrow("save failed");
  });
});
