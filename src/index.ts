import { Worker } from "@notionhq/workers";
const worker = new Worker();
export default worker;
worker.customBlock("invoicePro", {
  name: "Invoice & Payment Tracking",
  description: "Manage invoices and payments for your accounts.",
  icon: { type: "emoji", emoji: "🧾" },
  path: "./blocks/hello-world",
  command: "npx vite build",
  output: "dist",
  slashCommand: "invoice-pro",
  version: 1,
  grants: [
    {
      action: "page.read",
      resource: [
        "data_source:accounts",
        "data_source:invoices",
        "data_source:payments",
      ],
    },
    {
      action: "page.insert",
      resource: ["data_source:invoices", "data_source:payments"],
    },
    { action: "page.update", resource: "data_source:invoices" },
  ],
  dataSources: {
    accounts: {
      name: "Accounts",
      description: "Client accounts",
      properties: {
        name: { name: "Account Name", type: "title" },
        website: { name: "Website", type: "url" },
      },
    },
    invoices: {
      name: "Invoices",
      description: "Invoice records",
      properties: {
        name: { name: "Invoice #", type: "title" },
        client: { name: "Client", type: "relation" },
        issue: { name: "Issue date", type: "date" },
        due: { name: "Due date", type: "date" },
        total: { name: "Total", type: "number" },
        status: { name: "Status", type: "select" },
        description: { name: "Description", type: "rich_text" },
        email: { name: "Billing email", type: "email" },
      },
    },
    payments: {
      name: "Payments",
      description: "Recorded payments",
      properties: {
        name: { name: "Payment", type: "title" },
        invoice: { name: "Invoice", type: "relation" },
        amount: { name: "Amount", type: "number" },
        date: { name: "Date", type: "date" },
        method: { name: "Method", type: "select" },
      },
    },
  },
});
