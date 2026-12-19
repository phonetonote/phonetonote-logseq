import { API_URL } from "./api";
import { FeedItem } from "./feed";

// The key goes in a header, not the URL: request URLs end up in the server's router logs.
const keyHeader = (ptnKey: string) => ({ "X-PTN-Key": ptnKey });

export const loadPtnData = async (ptnKey: string): Promise<FeedItem[]> => {
  const data = await fetch(`${API_URL}/feed.json`, { headers: keyHeader(ptnKey) }).then((res) => res.json());
  if (data.error) {
    throw new Error(`error: ${data.error}`);
  }
  return data?.items ?? [];
};

const markItemSynced = async (item: FeedItem, ptnKey: string) => {
  const res = await fetch(`${API_URL}/feed/${encodeURIComponent(item.id)}.json`, {
    method: "PATCH",
    body: JSON.stringify({ status: "synced", synced_by: "logseq" }),
    headers: {
      ...keyHeader(ptnKey),
      "Content-type": "application/json; charset=UTF-8",
    },
  });
  if (!res.ok) {
    throw new Error(`could not mark ${item.id} as synced (${res.status})`);
  }
};

// Marks each item synced, trying a failed one once more. Returns the items that still failed:
// those were written to the graph but will come back in the next sync.
export const markItemsSynced = async (items: FeedItem[], ptnKey: string): Promise<FeedItem[]> => {
  const attempt = async (item: FeedItem) => {
    try {
      await markItemSynced(item, ptnKey);
    } catch {
      await markItemSynced(item, ptnKey);
    }
  };

  const results = await Promise.allSettled(items.map(attempt));
  return items.filter((item, i) => {
    const result = results[i];
    if (result.status === "rejected") console.error(result.reason);
    return result.status === "rejected";
  });
};
