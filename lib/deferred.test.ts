import { describe, expect, it, vi } from "vitest";
import { runAfterResponse } from "./deferred";

describe("runAfterResponse", () => {
  it("falls back to awaiting the task inline when called outside a Next.js request scope", async () => {
    let completed = false;
    await runAfterResponse(async () => {
      await Promise.resolve();
      completed = true;
    });

    expect(completed).toBe(true);
  });

  it("defers task execution via Next after() when inside a request scope", async () => {
    vi.resetModules();
    let scheduled: (() => Promise<void>) | undefined;
    const afterSpy = vi.fn((fn: () => Promise<void>) => {
      scheduled = fn;
    });

    vi.doMock("next/server", () => ({ after: afterSpy }));
    const { runAfterResponse: runDeferred } = await import("./deferred");

    let executed = false;
    await runDeferred(async () => {
      executed = true;
    });

    expect(afterSpy).toHaveBeenCalledTimes(1);
    expect(executed).toBe(false);

    await scheduled?.();
    expect(executed).toBe(true);
    vi.doUnmock("next/server");
  });
});
