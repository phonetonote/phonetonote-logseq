import { afterEach, expect, test } from "bun:test";
import { FeedItem } from "./feed";
import { loadPtnData, markItemsSynced } from "./ptn";

const realFetch = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = realFetch;
});

type Call = { url: string; init?: RequestInit };

const stubFetch = (respond: (call: Call) => Response) => {
  const calls: Call[] = [];
  globalThis.fetch = (async (url: string, init?: RequestInit) => {
    const call = { url, init };
    calls.push(call);
    return respond(call);
  }) as typeof fetch;
  return calls;
};

const item = (id: string): FeedItem => ({
  id,
  date_published: "2026-01-01T12:00:00Z",
  url: "",
  content_text: "hi",
  _ptr_sender_type: "sms",
});

test("loadPtnData sends the key in a header, not the URL", async () => {
  const calls = stubFetch(() => Response.json({ items: [item("a")] }));

  expect(await loadPtnData("secret-key")).toEqual([item("a")]);
  expect(calls[0].url).toBe("https://app.phonetonote.com/feed.json");
  expect(new Headers(calls[0].init?.headers).get("X-PTN-Key")).toBe("secret-key");
});

test("markItemsSynced sends the key in a header and not the body", async () => {
  const calls = stubFetch(() => new Response(null, { status: 202 }));

  expect(await markItemsSynced([item("a")], "secret-key")).toEqual([]);
  expect(calls[0].url).toBe("https://app.phonetonote.com/feed/a.json");
  expect(calls[0].init?.method).toBe("PATCH");
  expect(new Headers(calls[0].init?.headers).get("X-PTN-Key")).toBe("secret-key");
  expect(String(calls[0].init?.body)).not.toContain("secret-key");
});

test("markItemsSynced retries a failure once and returns what still failed", async () => {
  const attempts: Record<string, number> = {};
  stubFetch(({ url }) => {
    attempts[url] = (attempts[url] ?? 0) + 1;
    if (url.endsWith("/flaky.json") && attempts[url] === 1) return new Response(null, { status: 500 });
    if (url.endsWith("/broken.json")) return new Response(null, { status: 500 });
    return new Response(null, { status: 202 });
  });

  const failed = await markItemsSynced([item("ok"), item("flaky"), item("broken")], "k");

  expect(failed.map((i) => i.id)).toEqual(["broken"]);
  expect(attempts["https://app.phonetonote.com/feed/ok.json"]).toBe(1);
  expect(attempts["https://app.phonetonote.com/feed/flaky.json"]).toBe(2);
  expect(attempts["https://app.phonetonote.com/feed/broken.json"]).toBe(2);
});
