import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

import { mergeFileUploadSelection } from "./file-upload-selection.ts";

const source = async (path) => readFile(new URL(path, import.meta.url), "utf8");
const field = await source("../components/file-upload-field.tsx");
const styles = await source("../app.css");

test("multiple selection appends files and allows selecting the same file again", () => {
  const first = { name: "report.pdf" };
  const second = { name: "photo.png" };
  assert.deepEqual(mergeFileUploadSelection([first], [second], true), { files: [first, second], error: null });
  assert.deepEqual(mergeFileUploadSelection([first], [first], true), { files: [first, first], error: null });
});

test("single selection replaces the current file and rejects multiple incoming files", () => {
  const first = { name: "old.xlsx" };
  const second = { name: "new.xlsx" };
  assert.deepEqual(mergeFileUploadSelection([first], [second], false), { files: [second], error: null });
  assert.deepEqual(mergeFileUploadSelection([first], [first, second], false), {
    files: [first],
    error: "一次只能选择一个文件。",
  });
});

test("shared field keeps accessible selection, drag/drop, thumbnails, status, progress, retry, and removal", () => {
  assert.match(field, /role="group"/);
  assert.match(field, /aria-label=\{label\}/);
  assert.match(field, /onDrop=\{variant === "dropzone" \? handleDrop : undefined\}/);
  assert.match(field, /URL\.createObjectURL/);
  assert.match(field, /statusLabels\[status\]/);
  assert.match(field, /<progress max=\{100\} value=\{progress\}/);
  assert.match(field, /onClick=\{retryUpload\}/);
  assert.match(field, /移除/);
  assert.match(field, /event\.currentTarget\.value = ""/);
  assert.match(styles, /@media \(max-width: 639px\)/);
  assert.match(styles, /@media \(prefers-reduced-motion: reduce\)[\s\S]*?file-upload-field/);
});

test("shared upload colors follow the global theme in public and admin pages", () => {
  const palette = styles.match(/\.file-upload-field\s*\{([\s\S]*?)\n\}/)?.[1] ?? "";
  for (const token of ["--theme-border", "--theme-card", "--theme-text", "--theme-muted", "--theme-accent-contrast", "--theme-danger"]) {
    assert.match(palette, new RegExp(`var\\(${token}\\)`));
  }
  assert.match(palette, /--file-upload-border:\s*color-mix\(in srgb, var\(--theme-text\) 45%, var\(--theme-border\)\)/);
  assert.doesNotMatch(palette, /--admin-|#[0-9a-f]{3,8}\b|rgb\(/i);
  assert.match(styles, /\.file-upload-field__status--uploaded\s*\{[^}]*var\(--theme-success\)/);
});

test("AI salon posters use the shared image upload field without a URL entry", async () => {
  const salonManage = await source("../routes/ai-salon-manage.tsx");
  const salonClient = await source("./ai-salon-client.ts");
  assert.match(salonManage, /<FileUploadField/);
  assert.match(salonManage, /\.jpg,\.jpeg,\.png,\.webp,image\/jpeg,image\/png,image\/webp/);
  assert.match(salonManage, /onRetry=\{\(\) => void uploadPoster\(posterFiles\[0\]\)\}/);
  assert.match(salonManage, /alt="活动海报预览"/);
  assert.match(salonManage, /border-border-subtle object-contain/);
  assert.doesNotMatch(salonManage, /border-white\/10/);
  assert.match(salonManage, /移除海报/);
  assert.doesNotMatch(salonManage, /海报地址/);
  assert.doesNotMatch(salonManage, /<input[^>]*type="url"[^>]*value=\{draft\.posterUrl\}/);
  assert.match(salonClient, /body\.append\("poster", file\)/);
  assert.match(salonClient, /"\/api\/admin\/ai-salon\/posters"/);
});

test("all native upload entry points use the shared field except the existing avatar interaction", async () => {
  const paths = [
    "../routes/dashboard/weekly-reports.tsx",
    "../routes/dashboard/assignments.tsx",
    "../routes/admin/assignment-management.tsx",
    "../routes/users/registrations.tsx",
    "../components/personal-timetable-upload.tsx",
    "../routes/admin/admission-qr-settings.tsx",
  ];
  for (const path of paths) assert.match(await source(path), /FileUploadField/);

  const communityEditor = await source("../components/community-markdown-editor.tsx");
  const composer = await source("../components/community-composer.tsx");
  const thread = await source("../routes/dashboard/community-post.tsx");
  assert.match(composer, /CommunityMarkdownEditor/);
  assert.match(thread, /CommunityMarkdownEditor/);
  assert.match(communityEditor, /uploadConfig\.key/);
  assert.match(communityEditor, /type="file" accept=\{accept\}/);

  const layout = await source("../routes/dashboard/layout.tsx");
  assert.match(layout, /import \{ CoBuilderBadgeUnlockToast \}/);
  assert.doesNotMatch(layout, /ProfileDialog/);
  const avatar = await source("../routes/dashboard/community-member-profile.tsx");
  assert.match(avatar, /type="file"/);
  assert.match(avatar, /aria-label="更换头像"/);
  assert.match(avatar, /avatar: file/);
});

test("compact upload shows its field label and campus badge has a clear upload action and format hint", async () => {
  assert.ok(field.includes('<strong>{variant === "dropzone" ? chooserLabel : label}</strong>'));
  const editor = await source("../components/campus-team-editor.tsx");
  assert.ok(editor.includes('label="队徽（选填）"'));
  assert.ok(editor.includes('triggerLabel={badgeUrl || badgeFiles.length ? "更换队徽" : "上传队徽"}'));
  assert.ok(editor.includes('hint="JPG、PNG 或 WebP，不超过 10 MB"'));
});
