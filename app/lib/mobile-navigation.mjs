const VIEW_TO_PAGE = {
  overview: "home",
  sales: "sales",
  purchases: "purchases",
  inventory: "stock",
  analytics: "analytics",
  contacts: "contacts",
  suppliers: "suppliers",
  accounting: "accounting",
  reports: "reports",
  "sales-team": "sales-team",
  settings: "settings",
  "not-found": "not-found",
};

const PAGE_TO_VIEW = Object.fromEntries(
  Object.entries(VIEW_TO_PAGE).map(([view, page]) => [page, view]),
);
PAGE_TO_VIEW["not-found"] = "overview";

export function workspacePageForView(view) {
  return VIEW_TO_PAGE[view] || "home";
}

export function viewForWorkspacePage(page) {
  return PAGE_TO_VIEW[page] || "settings";
}

export const managerMorePages = [
  "purchases",
  "analytics",
  "contacts",
  "suppliers",
  "accounting",
  "reports",
  "sales-team",
  "settings",
];
