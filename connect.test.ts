import { expect, test } from "bun:test";
import { FetchFn, pollForKey, startConnect } from "./connect";

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });

// A fake clock: sleeping advances time instantly.
const fakeTime = () => {
  let t = 0;
  return {
    now: () => t,
    sleep: async (ms: number) => {
      t += ms;
    },
  };
};

// Answers each poll with the next response; an Error is thrown as a network failure.
const scripted = (responses: (Response | Error)[]) => {
  const calls: { url: string; body: unknown }[] = [];
  const fetchFn: FetchFn = async (url, init) => {
    calls.push({ url, body: JSON.parse(String(init?.body)) });
    const next = responses.shift();
    if (!next) throw new Error("no more responses");
    if (next instanceof Error) throw next;
    return next;
  };
  return { fetchFn, calls };
};

test("startConnect asks for a logseq code and returns the response", async () => {
  const request = {
    device_code: "dev123",
    user_code: "ABCD-2345",
    verification_url: "https://dashboard.phonetonote.com/connect?code=ABCD-2345",
    expires_in: 600,
    interval: 2,
  };
  const { fetchFn, calls } = scripted([json(201, request)]);

  expect(await startConnect(fetchFn)).toEqual(request);
  expect(calls).toEqual([{ url: "https://app.phonetonote.com/connect/requests", body: { client: "logseq" } }]);
});

test("startConnect throws when the server refuses", async () => {
  const { fetchFn } = scripted([json(429, { error: "rate_limited" })]);
  await expect(startConnect(fetchFn)).rejects.toThrow("429");
});

test("pollForKey returns the key once approved", async () => {
  const clock = fakeTime();
  const { fetchFn, calls } = scripted([
    json(202, { status: "pending" }),
    json(202, { status: "pending" }),
    json(200, { ptnKey: "key-abc" }),
  ]);

  const result = await pollForKey("dev123", { interval: 2, expiresIn: 600, fetchFn, ...clock });

  expect(result).toEqual({ status: "connected", ptnKey: "key-abc" });
  expect(calls).toHaveLength(3);
  expect(calls[0]).toEqual({ url: "https://app.phonetonote.com/connect/token", body: { device_code: "dev123" } });
  expect(clock.now()).toBe(6000);
});

test("pollForKey returns expired on 410", async () => {
  const { fetchFn } = scripted([json(202, { status: "pending" }), json(410, { error: "expired" })]);

  expect(await pollForKey("dev123", { interval: 2, expiresIn: 600, fetchFn, ...fakeTime() })).toEqual({
    status: "expired",
  });
});

test("pollForKey gives up when expires_in runs out", async () => {
  const pending = Array.from({ length: 10 }, () => json(202, { status: "pending" }));
  const { fetchFn, calls } = scripted(pending);

  const result = await pollForKey("dev123", { interval: 2, expiresIn: 10, fetchFn, ...fakeTime() });

  expect(result).toEqual({ status: "expired" });
  expect(calls).toHaveLength(4); // polls at 2, 4, 6 and 8 seconds; stops at 10
});

test("pollForKey stops when cancelled", async () => {
  const controller = new AbortController();
  const clock = fakeTime();
  const { fetchFn, calls } = scripted([json(202, { status: "pending" })]);
  const sleep = async (ms: number) => {
    await clock.sleep(ms);
    if (clock.now() >= 4000) controller.abort();
  };

  const result = await pollForKey("dev123", {
    interval: 2,
    expiresIn: 600,
    fetchFn,
    sleep,
    now: clock.now,
    signal: controller.signal,
  });

  expect(result).toEqual({ status: "cancelled" });
  expect(calls).toHaveLength(1);
});

test("pollForKey retries after a network error", async () => {
  const { fetchFn, calls } = scripted([new TypeError("fetch failed"), json(200, { ptnKey: "key-abc" })]);

  const result = await pollForKey("dev123", { interval: 2, expiresIn: 600, fetchFn, ...fakeTime() });

  expect(result).toEqual({ status: "connected", ptnKey: "key-abc" });
  expect(calls).toHaveLength(2);
});
