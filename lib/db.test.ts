import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  connect: vi.fn(),
}));

vi.mock("mongoose", () => ({
  default: {
    connect: mocks.connect,
  },
}));

const originalMongoUri = process.env.MONGODB_URI;

describe("connectDB serverless pooling", () => {
  beforeEach(() => {
    vi.resetModules();
    vi.clearAllMocks();
    process.env.MONGODB_URI = "mongodb://localhost:27017/chronicle-test";
    (globalThis as unknown as { mongoose?: { conn: unknown; promise: unknown } }).mongoose =
      undefined;
  });

  afterEach(() => {
    process.env.MONGODB_URI = originalMongoUri;
    (globalThis as unknown as { mongoose?: { conn: unknown; promise: unknown } }).mongoose =
      undefined;
  });

  it("configures serverless pooling options and reuses healthy connections", async () => {
    const healthyConn = { connection: { readyState: 1 } };
    mocks.connect.mockResolvedValue(healthyConn);

    const { connectDB } = await import("./db");
    const first = await connectDB();
    const second = await connectDB();

    expect(first).toBe(healthyConn);
    expect(second).toBe(healthyConn);
    expect(mocks.connect).toHaveBeenCalledTimes(1);
    expect(mocks.connect).toHaveBeenCalledWith(
      "mongodb://localhost:27017/chronicle-test",
      expect.objectContaining({
        maxPoolSize: 10,
        minPoolSize: 0,
        bufferCommands: false,
      }),
    );
  });

  it("resets cached connection and reconnects when readyState is not 1", async () => {
    const staleConn = { connection: { readyState: 1 } };
    const freshConn = { connection: { readyState: 1 } };
    mocks.connect.mockResolvedValueOnce(staleConn).mockResolvedValueOnce(freshConn);

    const { connectDB } = await import("./db");
    await connectDB();
    staleConn.connection.readyState = 0;

    const reconnected = await connectDB();
    expect(reconnected).toBe(freshConn);
    expect(mocks.connect).toHaveBeenCalledTimes(2);
  });
});
