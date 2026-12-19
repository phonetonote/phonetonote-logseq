// Pairing-code connect flow, served by ptn-rails ConnectController.

import { API_URL } from "./api";

export type FetchFn = (url: string, init?: RequestInit) => Promise<Response>;
export type SleepFn = (ms: number, signal?: AbortSignal) => Promise<void>;

export type ConnectRequest = {
  device_code: string;
  user_code: string;
  verification_url: string;
  expires_in: number;
  interval: number;
};

export type PollResult = { status: "connected"; ptnKey: string } | { status: "expired" } | { status: "cancelled" };

const jsonPost = (body: unknown): RequestInit => ({
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify(body),
});

export const startConnect = async (fetchFn: FetchFn = fetch): Promise<ConnectRequest> => {
  const res = await fetchFn(`${API_URL}/connect/requests`, jsonPost({ client: "logseq" }));
  if (res.status !== 201) {
    throw new Error(`could not start connecting to phonetonote (${res.status})`);
  }

  const data = await res.json();
  const valid =
    typeof data?.device_code === "string" &&
    typeof data?.user_code === "string" &&
    typeof data?.verification_url === "string" &&
    typeof data?.expires_in === "number" &&
    typeof data?.interval === "number";
  if (!valid) {
    throw new Error("could not start connecting to phonetonote (unexpected response)");
  }

  return data;
};

export const sleep: SleepFn = (ms, signal) =>
  new Promise((resolve) => {
    const timer = setTimeout(resolve, ms);
    signal?.addEventListener(
      "abort",
      () => {
        clearTimeout(timer);
        resolve();
      },
      { once: true }
    );
  });

export const pollForKey = async (
  deviceCode: string,
  {
    interval,
    expiresIn,
    fetchFn = fetch,
    sleep: sleepFn = sleep,
    signal,
    now = Date.now,
  }: {
    interval: number;
    expiresIn: number;
    fetchFn?: FetchFn;
    sleep?: SleepFn;
    signal?: AbortSignal;
    now?: () => number;
  }
): Promise<PollResult> => {
  const deadline = now() + expiresIn * 1000;

  while (true) {
    await sleepFn(interval * 1000, signal);
    if (signal?.aborted) return { status: "cancelled" };
    if (now() >= deadline) return { status: "expired" };

    let res: Response;
    try {
      res = await fetchFn(`${API_URL}/connect/token`, { ...jsonPost({ device_code: deviceCode }), signal });
    } catch {
      if (signal?.aborted) return { status: "cancelled" };
      continue; // network error: try again on the next poll
    }

    if (res.status === 410) return { status: "expired" };
    if (res.status === 200) {
      const data = await res.json().catch(() => null);
      if (typeof data?.ptnKey === "string" && data.ptnKey.length > 0) {
        return { status: "connected", ptnKey: data.ptnKey };
      }
    }
    // 202 pending, 429 rate limited, or a server error: poll again.
  }
};
