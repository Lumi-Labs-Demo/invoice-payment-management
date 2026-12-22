import type { NotionPage } from "./notion";
export const money = (n: number) =>
  new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(
    n || 0,
  );
export const key = (s: string) => s.replaceAll("-", "").toLowerCase();
export const get = (page: NotionPage, property: string): any =>
  page.getPropertyByKey(property);
export const text = (page: NotionPage, property: string) => {
  const value = get(page, property);
  return (value?.title || value?.richText || [])
    .map((entry: any) => entry.plainText ?? entry.text?.content ?? "")
    .join("");
};
export const num = (p: NotionPage, k: string) => get(p, k)?.number ?? 0;
export const date = (p: NotionPage, k: string) =>
  get(p, k)?.date?.start?.slice(0, 10) || "";
export const rel = (p: NotionPage, k: string) =>
  get(p, k)?.relation?.[0]?.id || "";
export const option = (p: NotionPage, k: string) =>
  get(p, k)?.select?.name || "";
export const fmt = (s: string) =>
  s
    ? new Date(s + "T12:00:00").toLocaleDateString("en-US", {
        month: "short",
        day: "numeric",
        year: "numeric",
      })
    : "—";
export const today = () => new Date().toLocaleDateString("en-CA");
// SDK writes accept plain text only. Chunk by Unicode code points below the 2,000-character limit.
export function textEntries(value: string) {
  if (typeof value !== "string")
    throw new TypeError("Text content must be a string");
  const points = Array.from(value);
  const items: { type: "text"; text: { content: string } }[] = [];
  for (let i = 0; i < points.length; i += 1000)
    items.push({
      type: "text",
      text: { content: points.slice(i, i + 1000).join("") },
    });
  return items;
}
export const title = (s: string) => ({
  type: "title" as const,
  title: textEntries(s),
});
export const rich = (s: string) => ({
  type: "rich_text" as const,
  richText: textEntries(s),
});
export const dt = (s: string) => ({
  type: "date" as const,
  date: s ? { start: s } : null,
});
export type Draft = {
  name: string;
  client: string;
  issue: string;
  due: string;
  total: string;
  description: string;
  email: string;
  status: string;
};
export const blank = (): Draft => ({
  name: `INV-${new Date().getFullYear()}-${Date.now().toString().slice(-6)}`,
  client: "",
  issue: today(),
  due: "",
  total: "",
  description: "",
  email: "",
  status: "Draft",
});
