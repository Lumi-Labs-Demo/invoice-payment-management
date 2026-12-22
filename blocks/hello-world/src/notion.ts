import { useQuerySubscription } from "@notionhq/custom-blocks/react";
import { NotionDataSource } from "@notionhq/custom-blocks/data-sources";
import {
  createPage,
  type NotionPagePropertyWrites,
  type NotionPageData,
  type NotionPage as PageRef,
} from "@notionhq/custom-blocks/pages";

export type NotionPage = {
  id: string;
  getPropertyByKey: NotionPageData["getPropertyByKey"];
  updateByKey: PageRef["updateByKey"];
};
export function useDataSource(key: string, opts: { limit: number }) {
  const result = useQuerySubscription(
    NotionDataSource.fromKey(key).createQuery(),
    opts,
  );
  return {
    items: result.items.map(({ page, data }) => ({
      id: page.target.pageId,
      getPropertyByKey: data.getPropertyByKey.bind(data),
      updateByKey: page.updateByKey.bind(page),
    })),
    isLoading: result.status === "loading",
    hasMore: result.hasMore,
    error: result.status === "error" ? result.error : undefined,
  };
}
export const dataSources = {
  create: (key: string, input: { properties: NotionPagePropertyWrites }) =>
    createPage({
      parent: { type: "data_source_key", dataSourceKey: key },
      properties: input.properties,
    }),
};
