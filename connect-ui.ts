// The connect dialog, drawn in the plugin's own main UI frame.

type Action = { label: string; primary?: boolean; onClick: () => void };

const STYLE = `
  :root { color-scheme: light dark; }
  html, body { margin: 0; height: 100%; background: transparent; }
  .ptn-backdrop {
    position: fixed; inset: 0; display: flex; align-items: center; justify-content: center;
    background: rgba(0, 0, 0, 0.4);
    font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
  }
  .ptn-dialog {
    min-width: 320px; padding: 28px 32px; border-radius: 10px; text-align: center;
    box-shadow: 0 12px 40px rgba(0, 0, 0, 0.3);
  }
  .ptn-dialog.light { background: #fff; color: #222; }
  .ptn-dialog.dark { background: #1f2428; color: #e6e6e6; }
  .ptn-title { margin: 0 0 16px; font-size: 16px; font-weight: 600; }
  .ptn-code {
    margin: 0 0 12px; font: 600 40px/1.2 ui-monospace, SFMono-Regular, Menlo, monospace; letter-spacing: 0.08em;
  }
  .ptn-status { margin: 0 0 24px; font-size: 14px; opacity: 0.75; }
  .ptn-actions { display: flex; gap: 8px; justify-content: center; }
  .ptn-actions button {
    padding: 8px 14px; border-radius: 6px; font-size: 14px; cursor: pointer;
    border: 1px solid currentColor; background: transparent; color: inherit;
  }
  .ptn-actions button.primary { background: #2f6feb; border-color: #2f6feb; color: #fff; }
`;

let theme: "light" | "dark" = "light";

export const setTheme = (value: string | undefined) => {
  theme = value === "dark" ? "dark" : "light";
};

const el = <K extends keyof HTMLElementTagNameMap>(tag: K, className: string, text?: string) => {
  const node = document.createElement(tag);
  node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
};

export const renderDialog = ({
  title,
  code,
  status,
  actions,
}: {
  title: string;
  code?: string;
  status?: string;
  actions: Action[];
}) => {
  if (!document.getElementById("ptn-style")) {
    const style = document.createElement("style");
    style.id = "ptn-style";
    style.textContent = STYLE;
    document.head.appendChild(style);
  }

  const dialog = el("div", `ptn-dialog ${theme}`);
  dialog.append(el("h1", "ptn-title", title));
  if (code) dialog.append(el("p", "ptn-code", code));
  if (status) dialog.append(el("p", "ptn-status", status));

  const row = el("div", "ptn-actions");
  for (const action of actions) {
    const button = el("button", action.primary ? "primary" : "", action.label);
    button.addEventListener("click", action.onClick);
    row.append(button);
  }
  dialog.append(row);

  const backdrop = el("div", "ptn-backdrop");
  backdrop.append(dialog);

  const app = document.getElementById("app")!;
  app.replaceChildren(backdrop);
  row.querySelector<HTMLButtonElement>("button.primary")?.focus();
};
