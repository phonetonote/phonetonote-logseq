import { API_URL } from "./api";
import { FeedItem } from "./feed";

export const loadPtnData = async (ptnKey: string): Promise<FeedItem[]> => {
  const endpoint = `${API_URL}/feed.json?ptn_key=${ptnKey}`;

  const data = await fetch(endpoint).then((res) => res.json());
  if (data.error) {
    throw new Error(`error: ${data.error}`);
  }
  return data?.items ?? [];
};

export const markItemSynced = async (item: FeedItem, ptnKey: string) => {
  await fetch(`${API_URL}/feed/${item.id}.json`, {
    method: "PATCH",
    body: JSON.stringify({
      roam_key: `${ptnKey}`,
      status: "synced",
      synced_by: "logseq",
    }),
    headers: {
      "Content-type": "application/json; charset=UTF-8",
    },
  });
};
