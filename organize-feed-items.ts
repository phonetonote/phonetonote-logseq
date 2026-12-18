import { format } from "date-fns";
import { FeedItem } from "ptn-helpers";

export const organizeFeedItems = (
  feedItems: FeedItem[],
  dateFormat: string
): Record<string, Record<string, FeedItem[]>> => {
  const organized: Record<string, Record<string, FeedItem[]>> = {};

  for (const feedItem of feedItems) {
    const pageName = format(new Date(feedItem.date_published), dateFormat);
    const senderType = feedItem._ptr_sender_type;

    organized[pageName] ??= {};
    organized[pageName][senderType] ??= [];
    organized[pageName][senderType].push(feedItem);
  }

  return organized;
};
