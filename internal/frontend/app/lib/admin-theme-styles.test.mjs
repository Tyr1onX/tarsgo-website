import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const appCss = readFileSync(new URL("../app.css", import.meta.url), "utf8");
const adminCss = readFileSync(new URL("../admin-design.css", import.meta.url), "utf8");
const homeRoute = readFileSync(new URL("../routes/home.tsx", import.meta.url), "utf8");
const timeCoordinationRoute = readFileSync(new URL("../routes/admin/timetable-availability.tsx", import.meta.url), "utf8");

test("both themes provide semantic foreground and status tokens", () => {
  for (const token of ["--theme-accent-text", "--theme-success", "--theme-warning", "--theme-danger", "--theme-neutral"]) {
    assert.equal((appCss.match(new RegExp(token + "\\s*:", "g")) ?? []).length, 2, token + " should exist in dark and light themes");
  }
});

test("content panel spacing is a layered default with an explicit flush variant", () => {
  assert.match(adminCss, /@layer components\s*\{\s*\.admin-panel\s*\{\s*padding: var\(--admin-space-4\)/);
  assert.match(adminCss, /@media \(min-width: 640px\)\s*\{\s*\.admin-panel\s*\{\s*padding: var\(--admin-space-5\)/);
  assert.match(adminCss, /\.admin-panel--flush\s*\{\s*padding: 0;/);
  for (const route of ["admin/users", "admin/user-groups", "admin/registrations"]) {
    const page = readFileSync(new URL(`../routes/${route}.tsx`, import.meta.url), "utf8");
    assert.match(page, /className="admin-panel admin-panel--flush overflow-hidden"/);
  }
});

test("admin component colors resolve through the shared theme palette", () => {
  assert.match(adminCss, /--admin-surface:\s*var\(--theme-card\)/);
  assert.match(adminCss, /--admin-danger:\s*var\(--theme-danger\)/);
  assert.match(adminCss, /--admin-success:\s*var\(--theme-success\)/);
});

test("primary button keeps its foreground paired with its theme background", () => {
  assert.match(adminCss, /\.admin-design \.admin-button--primary\s*\{[^}]*background:\s*var\(--theme-accent-button\);[^}]*color:\s*var\(--admin-accent-on\);/s);
});

test("admin theme no longer overrides ordinary utility colors by class substring", () => {
  assert.doesNotMatch(adminCss, /\[class\*=/);
});

test("shared button hover does not introduce decorative movement or shadows", () => {
  assert.doesNotMatch(appCss, /\.motion-button:hover:not\(:disabled\)\s*\{[^}]*(?:transform|box-shadow):/s);
});

test("workbench status colors use semantic tokens without a duplicate light palette", () => {
  for (const token of ["--admin-danger-border", "--admin-warning-surface", "--admin-success", "--admin-neutral-surface"]) {
    assert.ok(adminCss.includes(token), token);
  }
  assert.match(adminCss, /\.admin-notice--neutral\s*\{[^}]*var\(--admin-neutral-surface\)/s);
  assert.doesNotMatch(adminCss, /:root\[data-theme="light"\]\s+\.admin-design\s+\.availability-heatmap__/);
  assert.match(timeCoordinationRoute, /admin-notice--error/);
  assert.match(timeCoordinationRoute, /admin-notice--warning/);
});

test("public image hero keeps its intentionally light text over the dark shade", () => {
  assert.match(homeRoute, /public-home-hero/);
  assert.match(homeRoute, /text-white/);
  assert.match(appCss, /\.public-home-hero-shade\s*\{[^}]*rgba\(10, 14, 14/s);
});
