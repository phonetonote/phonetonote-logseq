import { expect, test } from "bun:test";
import { FeedItem, itemToNode } from "./feed";

const baseItem: FeedItem = {
  id: "abc123",
  date_published: "2026-01-01T12:00:00Z",
  url: "https://example.com/",
  content_text: "  foo  ",
  _ptr_sender_type: "sms",
};

test("plain text is trimmed and tagged", () => {
  expect(itemToNode(baseItem, "ptn")).toEqual({ text: "foo #ptn", children: [] });
});

test("a link lists its open graph data as properties", () => {
  const node = itemToNode(
    {
      ...baseItem,
      content_text: "https://example.com/post",
      attachments: [
        {
          _ptr_media_type: "link",
          url: "https://example.com/post",
          title: " A post ",
          _ptr_open_graph_description: "about things",
          _ptr_open_graph_site_name: "Example",
          _ptr_open_graph_type: "article",
          _ptr_open_graph_image_url: "https://example.com/og.png",
        },
      ],
    },
    "ptn"
  );

  expect(node).toEqual({
    text: "https://example.com/post #ptn",
    children: [
      { text: "![](https://example.com/og.png)", children: [] },
      { text: "title:: A post", children: [] },
      { text: "open graph description:: about things", children: [] },
      { text: "open graph site name:: Example", children: [] },
      { text: "open graph type:: article", children: [] },
    ],
  });
});

test("an image becomes the block with its caption as a child", () => {
  const node = itemToNode(
    {
      ...baseItem,
      content_text: "",
      attachments: [{ _ptr_media_type: "image", url: "https://example.com/a.jpg", title: "a cat" }],
    },
    "ptn"
  );

  expect(node).toEqual({
    text: "![](https://example.com/a.jpg) #ptn",
    children: [{ text: "a cat", children: [] }],
  });
});
