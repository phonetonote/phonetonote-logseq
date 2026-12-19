// The feed shape is defined by ptn-rails app/views/messages/_feed_item.json.jbuilder
// (attachments by _feed_attachment.json.jbuilder).

const FEED_LINK_KEYS = [
  "title",
  "_ptr_open_graph_description",
  "_ptr_open_graph_site_name",
  "_ptr_open_graph_type",
] as const;

type FeedLinkKey = (typeof FEED_LINK_KEYS)[number];

type FeedAttachment = {
  [feedLinkKey in FeedLinkKey]?: string;
} & {
  _ptr_media_type: string;
  _ptr_open_graph_image_url?: string;
  url?: string;
};

export type FeedItem = {
  id: string;
  date_published: string;
  url: string;
  content_text: string;
  attachments?: FeedAttachment[];
  _ptr_sender_type: string;
};

export type PtnNode = {
  text: string;
  children: PtnNode[];
};

const leaf = (text: string): PtnNode => ({ text, children: [] });

export const itemToNode = (feedItem: FeedItem, hashtag: string): PtnNode => {
  const children: PtnNode[] = [];
  const attachments = feedItem.attachments ?? [];
  let text = feedItem.content_text ?? "";

  if (attachments.length > 1 && attachments[0]._ptr_media_type === "text") {
    attachments.forEach((attachment) => children.push(leaf(attachment.title ?? "")));
  } else {
    const attachment = attachments[0];

    switch (attachment?._ptr_media_type) {
      case "link":
        if (attachment._ptr_open_graph_image_url) {
          children.push(leaf(`![](${attachment._ptr_open_graph_image_url})`));
        }
        for (const key of FEED_LINK_KEYS) {
          const value = attachment[key];
          if (value) {
            children.push(leaf(`${key.replace("_ptr_", "").replace(/_/g, " ")}:: ${value.trim()}`));
          }
        }
        break;
      case "text":
        if (attachment.title) children.push(leaf(attachment.title));
        break;
      case "image":
        text = `![](${attachment.url})`;
        if (attachment.title) children.push(leaf(attachment.title)); // caption
        break;
      case "audio": {
        const title = feedItem.content_text?.trim() ? feedItem.content_text : "Audio Recording";
        text = `[${title}](${attachment.url})`;
        break;
      }
      case "document":
        if (attachment.url) text = `[${attachment.title || "document attachment"}](${attachment.url})`;
        break;
    }
  }

  // An item with no text of its own and a single child becomes that child.
  if (text.trim() === "" && children.length === 1) {
    text = children[0].text;
    children.length = 0;
  }

  text = text.trim();
  const hasPtnTag = /#\w+to(roam|note)/.test(text);
  if (hashtag && !hasPtnTag) {
    text = `${text} #${hashtag}`;
  }

  return { text, children };
};
