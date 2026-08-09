import test from "node:test";
import assert from "node:assert/strict";
import { viewForWorkspacePage, workspacePageForView } from "./mobile-navigation.mjs";

test("maps primary workspace pages to their existing deep-link views", () => {
  assert.equal(workspacePageForView("overview"), "home");
  assert.equal(workspacePageForView("sales"), "sales");
  assert.equal(workspacePageForView("inventory"), "stock");
  assert.equal(workspacePageForView("settings"), "settings");
});

test("maps workspace navigation back to stable application routes", () => {
  assert.equal(viewForWorkspacePage("home"), "overview");
  assert.equal(viewForWorkspacePage("sales"), "sales");
  assert.equal(viewForWorkspacePage("stock"), "inventory");
  assert.equal(viewForWorkspacePage("purchases"), "purchases");
  assert.equal(viewForWorkspacePage("more"), "settings");
});

test("preserves advanced view names when opened from More", () => {
  for (const view of ["analytics", "contacts", "suppliers", "accounting", "reports", "sales-team", "settings"]) {
    assert.equal(workspacePageForView(view), view);
  }
});

test("keeps invalid routes inside the app shell so the not-found state stays visible", () => {
  assert.equal(workspacePageForView("not-found"), "not-found");
  assert.equal(viewForWorkspacePage("not-found"), "overview");
});
