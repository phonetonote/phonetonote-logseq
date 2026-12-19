import "@logseq/libs";
import { loadPtnData, markItemsSynced } from "./ptn";
import { format } from "date-fns";
import { FeedItem, itemToNode, PtnNode } from "./feed";
import { organizeFeedItems } from "./organize-feed-items";
import { LSPluginBaseInfo, IBatchBlock } from "@logseq/libs/dist/LSPlugin.user";
import { settingSchema } from "./setting-schema";
import { pollForKey, startConnect } from "./connect";
import { renderDialog, setTheme } from "./connect-ui";

/**
 * main entry
 * @param baseInfo
 */
function main(baseInfo: LSPluginBaseInfo) {
  let loading = false;
  const findOrCreateParentUid = async (
    date: Date,
    parentBlock: string,
    dateFormat: string
  ): Promise<string> => {
    let datePageUid;
    const possibleExistingDatePage = await logseq.DB.datascriptQuery(`
              [
            :find (pull ?p [*])
            :where
            [?b :block/page ?p]
            [?p :block/journal? true]
            [?p :block/journal-day ?d]
            [(== ?d ${format(date, "yyyyMMdd")})]
          ]
    `);

    if (possibleExistingDatePage.length > 0) {
      datePageUid = possibleExistingDatePage[0][0]["uuid"];
    } else {
      const datePageTitle = format(date, dateFormat);

      const newDatePage = await window.logseq.Editor.createPage(
        datePageTitle,
        {},
        {
          journal: true,
          redirect: false,
        }
      );
      datePageUid = newDatePage!.uuid;
    }

    if (!parentBlock || parentBlock.length === 0) {
      return datePageUid;
    }

    const existingBlockQuery: any[][] = (await logseq.DB.datascriptQuery(`
          [
            :find (pull ?b [*])
            :where
            [?b :block/page ?p]
            [?p :block/journal? true]
            [?p :block/journal-day ?d]
            [(== ?d ${format(date, "yyyyMMdd")})]
          ]
    `)) ?? [[]];

    const existingBlocks = existingBlockQuery.map((x) => x[0]);
    const possibleExistingParentBlock = existingBlocks.filter(
      (x) => x["content"].trim() === parentBlock.trim()
    );

    if (possibleExistingParentBlock.length > 0) {
      const existingParentUuid = possibleExistingParentBlock[0]["uuid"];
      return existingParentUuid;
    }

    const newParentBlock = await window.logseq.Editor.appendBlockInPage(datePageUid, parentBlock);
    return newParentBlock!.uuid;
  };

  const getMessages = async (showNotifcation: boolean) => {
    const info = await logseq.App.getUserConfigs();

    if (loading) return;

    loading = true;

    try {
      const dateFormat = info?.["preferredDateFormat"] || "MMM do, yyyy";
      const ptnKey = logseq.settings?.["ptn_key"] as string | undefined;
      const parentBlock: string = (logseq.settings?.["parent_block"] as string) ?? "";

      if (!ptnKey) {
        logseq.UI.showMsg("phonetonote is not connected. click the phone icon to connect", "warning", {
          timeout: 2500,
        });
      } else {
        const items: FeedItem[] = await loadPtnData(ptnKey);
        const unmarked: FeedItem[] = [];

        if (items.length === 0 && showNotifcation) {
          logseq.UI.showMsg("no new items found", "success", { timeout: 1500 });
        } else {
          const organizedItems = organizeFeedItems(items, dateFormat);

          for (const pageName of Object.keys(organizedItems)) {
            for (const senderType of Object.keys(organizedItems[pageName])) {
              const feedItems: FeedItem[] = organizedItems[pageName][senderType];
              const date = new Date(feedItems[0].date_published),
                parentUid = await findOrCreateParentUid(date, parentBlock, dateFormat),
                batch = organizedItems[pageName][senderType]
                  .map((feedItem: FeedItem) => {
                    return itemToNode(feedItem, (logseq.settings?.["ptn_hashtag"] as string) || "ptn");
                  })
                  .map((node: PtnNode): IBatchBlock => {
                    return {
                      content: node.text,
                      children: node.children.map((child) => ({
                        content: child.text,
                      })),
                    };
                  });

              await logseq.Editor.insertBatchBlock(parentUid, batch, {
                sibling: false,
              });
              // Mark each group as soon as it's written, so a later failure doesn't leave
              // written items unmarked and duplicated on the next sync.
              unmarked.push(...(await markItemsSynced(feedItems, ptnKey)));
            }
          }
        }

        if (unmarked.length > 0) {
          logseq.UI.showMsg(
            `couldn't mark ${unmarked.length} message${unmarked.length === 1 ? "" : "s"} as synced. they may sync again`,
            "warning"
          );
        }
      }
    } catch (e) {
      const message = e instanceof Error ? e.message : String(e);
      logseq.UI.showMsg(message, "warning");
      console.error(e);
    } finally {
      loading = false;
    }
  };

  let connecting: AbortController | null = null;

  const closeDialog = () => {
    connecting?.abort();
    logseq.hideMainUI();
  };

  const openDashboard = (url: string) => {
    if (url.startsWith("https://")) logseq.App.openExternalLink(url);
  };

  const connect = async () => {
    if (connecting) {
      logseq.showMainUI({ autoFocus: true });
      return;
    }

    const controller = new AbortController();
    connecting = controller;

    try {
      setTheme(await logseq.App.getStateFromStore<string>("ui/theme").catch(() => undefined));

      let request;
      try {
        request = await startConnect();
      } catch (e) {
        logseq.UI.showMsg(e instanceof Error ? e.message : String(e), "warning");
        return;
      }

      renderDialog({
        title: "Connect phonetonote",
        code: request.user_code,
        status: "Waiting for approval…",
        actions: [
          { label: "Open dashboard", primary: true, onClick: () => openDashboard(request.verification_url) },
          { label: "Cancel", onClick: closeDialog },
        ],
      });
      logseq.showMainUI({ autoFocus: true });
      openDashboard(request.verification_url);

      const result = await pollForKey(request.device_code, {
        interval: request.interval,
        expiresIn: request.expires_in,
        signal: controller.signal,
      });

      if (result.status === "connected") {
        logseq.updateSettings({ ptn_key: result.ptnKey });
        logseq.hideMainUI();
        logseq.UI.showMsg("phonetonote is connected", "success");
        connecting = null;
        getMessages(true);
      } else if (result.status === "expired") {
        renderDialog({
          title: "The code expired",
          actions: [
            {
              label: "Start again",
              primary: true,
              onClick: () => {
                connecting = null;
                connect();
              },
            },
            { label: "Cancel", onClick: closeDialog },
          ],
        });
      } else {
        logseq.hideMainUI();
      }
    } finally {
      if (connecting === controller) connecting = null;
    }
  };

  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") closeDialog();
  });

  logseq.on("ui:visible:changed", ({ visible }) => {
    if (!visible) connecting?.abort();
  });

  logseq.provideModel({
    async loadPtnAndNotify() {
      if (logseq.settings?.["ptn_key"]) {
        getMessages(true);
      } else {
        connect();
      }
    },
  });

  logseq.App.registerCommandPalette({ key: "phonetonote-connect", label: "phonetonote: connect" }, () => connect());

  logseq.App.registerUIItem("toolbar", {
    key: "phonetonote-logseq",
    template: `
      <a data-on-click="loadPtnAndNotify"
         class="button">
        <i class="ti ti-device-mobile-message"></i>
      </a>
    `,
  });

  logseq.useSettingsSchema(settingSchema);

  if (logseq.settings?.["auto_sync"]) {
    getMessages(false);
    window.setInterval(() => getMessages(false), 1000 * 90);
  }
}

logseq.ready(main).catch(console.error);
