import { ApiError, apiRequest, buildApiUrl, type ApiEnvelope } from "~/lib/api-client";

export interface AssignmentFile {
  id: number;
  fileName: string;
  contentType: string;
  size: number;
  downloadUrl: string;
  mirrorEligible?: boolean;
}

export interface AssignmentMaterialFile {
  id: number;
  fileName: string;
  contentType: string;
  size: number;
  downloadUrl: string;
  createdAt: string;
}

export interface AssignmentReview {
  id: number;
  reviewerId: number;
  score?: number;
  decision: "passed" | "needs_redo";
  comment: string;
  createdAt: string;
}

export interface AssignmentSubmission {
  id: number;
  attempt: number;
  submittedAt: string;
  isLate: boolean;
  status: "submitted" | "graded";
  decision?: "passed" | "needs_redo";
  files: AssignmentFile[];
  reviews: AssignmentReview[];
}

export interface Assignment {
  id: number;
  groupId: number;
  groupName: string;
  creatorId: number;
  title: string;
  description: string;
  dueAt: string;
  attachmentRequirements: string;
  isGroupWide: boolean;
  cohortFormIds: number[] | null;
  createdAt: string;
  publicationStatus?: "published" | "withdrawn";
  canDelete?: boolean;
  status?: "pending" | "overdue" | "submitted" | "passed" | "needs_redo";
  isLate?: boolean;
  targetCount: number;
  submittedCount: number;
  reviewedCount: number;
  passedCount: number;
  latestSubmission?: AssignmentSubmission;
  materialFiles?: AssignmentMaterialFile[];
}

export interface MyAssignmentDetail {
  assignment: Assignment;
  submissions: AssignmentSubmission[];
}

export interface AssignmentMember {
  userId: number;
  name: string;
  status: string;
  isLate: boolean;
  latestSubmission?: AssignmentSubmission;
  submissions: AssignmentSubmission[];
}

export interface AdminAssignmentDetail {
  assignment: Assignment;
  members: AssignmentMember[];
}

export interface AssignmentPublishResult {
  assignment: Assignment;
  materialFiles: AssignmentMaterialFile[];
}

export interface BitableReconcileSummary {
  created: number;
  updated: number;
  failed: number;
}

export interface AssignmentMemberOption {
  userId: number;
  name: string;
  formerMember?: boolean;
}

export interface AssignmentCohortOption {
  formId: number;
  title: string;
  members: AssignmentMemberOption[];
}

export interface AssignmentInput {
  groupId: number;
  title: string;
  description: string;
  dueAt: string;
  attachmentRequirements: string;
  isGroupWide: boolean;
  targetUserIds: number[];
  cohortFormIds: number[];
}

export type AssignmentTodo = Pick<Assignment, "id" | "title" | "dueAt" | "status">;

// A chunk is bounded by the network gateway, not by the file's total size.
function sendChunk(path: string, chunk: Blob, signal: AbortSignal, progress: (bytes: number) => void) {
  return new Promise<void>((resolve, reject) => {
    const request = new XMLHttpRequest();
    let timer: ReturnType<typeof setTimeout>;
    let timeout = false;
    const abort = () => request.abort();
    const reset = () => {
      clearTimeout(timer);
      timer = setTimeout(() => { timeout = true; request.abort(); }, 60_000);
    };
    const finish = (error?: Error) => {
      clearTimeout(timer);
      signal.removeEventListener("abort", abort);
      if (error) reject(error); else resolve();
    };
    if (signal.aborted) { reject(new ApiError("上传已取消", 400)); return; }
    request.open("PUT", buildApiUrl(path));
    request.withCredentials = true;
    request.setRequestHeader("Accept", "application/json");
    request.setRequestHeader("Content-Type", "application/octet-stream");
    request.upload.onprogress = (event) => { reset(); progress(Math.min(event.loaded, chunk.size)); };
    request.upload.onload = reset;
    request.onerror = () => finish(new ApiError("网络连接中断，请重新上传", 400));
    request.onabort = () => finish(new ApiError(timeout ? "上传长时间无响应，请检查网络后重试" : "上传已取消", 400));
    request.onload = () => {
      let payload: ApiEnvelope<unknown> | null = null;
      try { payload = JSON.parse(request.responseText); } catch { /* gateway response */ }
      if (request.status >= 200 && request.status < 300 && payload && payload.code < 400) finish();
      else finish(new ApiError(payload?.message ?? (request.status === 413 ? "网络入口拒绝上传分片，请联系管理员" : "上传失败，请检查网络后重试"), payload?.code ?? request.status));
    };
    signal.addEventListener("abort", abort, { once: true });
    reset();
    try { request.send(chunk); } catch { finish(new ApiError("无法发送上传分片，请重新上传", 400)); }
  });
}

function uploadAssignmentFiles<T>(purpose: "submission" | "publish" | "materials", scopeId: number, files: File[], path: string, fields: object, onProgress: (value: number) => void, onProcessing: () => void, headers?: Record<string, string>) {
  const controller = new AbortController();
  const base = purpose === "submission" ? "/api/assignment-uploads" : "/api/admin/assignment-uploads";
  let processing = false;
  const promise = (async () => {
    let ticket: { id: string; chunkSize: number } | undefined;
    let complete = false;
    try {
      ticket = await apiRequest<typeof ticket>(base, { method: "POST", body: { purpose, scopeId, files: files.map(({ name, size }) => ({ name, size })) }, signal: AbortSignal.any([controller.signal, AbortSignal.timeout(60_000)]) });
      if (!ticket?.id || !Number.isSafeInteger(ticket.chunkSize) || ticket.chunkSize <= 0) throw new ApiError("服务器上传任务无效，请重试", 400);
      const total = files.reduce((sum, file) => sum + file.size, 0);
      let sent = 0;
      onProgress(0);
      for (const [index, file] of files.entries()) {
        for (let offset = 0; offset < file.size; offset += ticket.chunkSize) {
          const chunk = file.slice(offset, offset + ticket.chunkSize);
          await sendChunk(`${base}/${ticket.id}/${index}?offset=${offset}`, chunk, controller.signal, (bytes) => onProgress(Math.floor((sent + bytes) * 100 / total)));
          sent += chunk.size;
          onProgress(Math.floor(sent * 100 / total));
        }
      }
      if (controller.signal.aborted) throw new ApiError("上传已取消", 400);
      processing = true;
      onProcessing();
      const result = await apiRequest<T>(path, { method: "POST", body: { ...fields, uploadId: ticket.id }, headers, signal: AbortSignal.timeout(65_000) });
      complete = true;
      return result;
    } catch (cause) {
      if (processing && (!(cause instanceof ApiError) || cause.status >= 500)) throw new ApiError("提交结果待确认，请刷新作业详情核对后再重试", 0);
      if (cause instanceof ApiError) throw cause;
      throw new ApiError(controller.signal.aborted ? "上传已取消" : "上传连接超时或中断，请重新上传", 400);
    } finally {
      if (ticket && !complete) {
        try { await apiRequest(`${base}/${ticket.id}`, { method: "DELETE", signal: AbortSignal.timeout(5_000) }); } catch { /* server expires abandoned batches */ }
      }
    }
  })();
  return { promise, cancel: () => { if (!processing) controller.abort(); } };
}

export const assignmentClient = {
 listTodos: () => apiRequest<AssignmentTodo[]>("/api/assignments/todos"),
  listMine: () => apiRequest<Assignment[]>("/api/assignments"),
  getMine: (id: number) => apiRequest<MyAssignmentDetail>(`/api/assignments/${id}`),
  submit: (id: number, files: File[], onProgress: (value: number) => void, onProcessing: () => void) =>
    uploadAssignmentFiles<MyAssignmentDetail>("submission", id, files, `/api/assignments/${id}/submissions`, {}, onProgress, onProcessing),
  adminTodos: () => apiRequest<{ reviewCount: number; groups: { groupId: number; groupName: string; reviewCount: number }[] }>("/api/admin/assignments/todos"),
  feishuBindingStatus: () => apiRequest<{ bound: boolean; appId: string }>("/api/admin/integrations/feishu/binding-status", { cache: "no-store" }),
  createFeishuLinkCode: () => apiRequest<{ code: string; expiresInSeconds: number }>("/api/admin/integrations/feishu/link-code", { method: "POST" }),
  reconcileBitable: (assignmentId: number, memberId: number) => apiRequest<BitableReconcileSummary>(`/api/admin/integrations/feishu/bitable/reconcile?assignmentId=${assignmentId}&memberId=${memberId}`, { method: "POST" }),
  listAdmin: (groupId?: number) => apiRequest<Assignment[]>(`/api/admin/assignments${groupId ? `?groupId=${groupId}` : ""}`),
  listGroupMembers: (groupId: number) => apiRequest<AssignmentMemberOption[]>(`/api/admin/assignment-members?groupId=${groupId}`),
  listCohorts: (groupId: number) => apiRequest<AssignmentCohortOption[]>(`/api/admin/assignment-cohorts?groupId=${groupId}`),
  create: (input: AssignmentInput) => apiRequest<Assignment>("/api/admin/assignments", { method: "POST", body: input }),
  publishWithMaterials: (input: AssignmentInput, files: File[], requestId: string, onProgress: (value: number) => void, onProcessing: () => void) =>
    uploadAssignmentFiles<AssignmentPublishResult>("publish", input.groupId, files, "/api/admin/assignments/publish", { assignment: input }, onProgress, onProcessing, { "Idempotency-Key": requestId }),
  addRecipients: (id: number, userIds: number[]) => apiRequest<Assignment>(`/api/admin/assignments/${id}/recipients`, { method: "POST", body: { userIds } }),
  update: (id: number, input: AssignmentInput) => apiRequest<Assignment>(`/api/admin/assignments/${id}`, { method: "PATCH", body: input }),
  setPublicationStatus: (id: number, status: "published" | "withdrawn") =>
    apiRequest<Assignment>(`/api/admin/assignments/${id}/status`, { method: "PATCH", body: { status } }),
  delete: (id: number) => apiRequest<{ id: number }>(`/api/admin/assignments/${id}`, { method: "DELETE" }),
  uploadMaterialFiles: (id: number, files: File[], onProgress: (value: number) => void, onProcessing: () => void) =>
    uploadAssignmentFiles<AssignmentMaterialFile[]>("materials", id, files, `/api/admin/assignments/${id}/materials`, {}, onProgress, onProcessing),
  removeMaterialFile: (assignmentId: number, fileId: number) =>
    apiRequest<AssignmentMaterialFile[]>(`/api/admin/assignments/${assignmentId}/materials/${fileId}`, { method: "DELETE" }),
  getAdmin: (id: number) => apiRequest<AdminAssignmentDetail>(`/api/admin/assignments/${id}`),
  review: (submissionId: number, input: { score: number; decision: "passed" | "needs_redo"; comment: string; files?: File[]; uploadTokens?: string[] }) => {
    const path = `/api/admin/assignments/submissions/${submissionId}/reviews`;
    if (!input.files?.length) {
      return apiRequest<AdminAssignmentDetail>(path, { method: "POST", body: { score: input.score, decision: input.decision, comment: input.comment } });
    }
    const body = new FormData();
    body.set("score", String(input.score));
    body.set("decision", input.decision);
    body.set("comment", input.comment);
    body.set("uploadTokens", JSON.stringify(input.uploadTokens ?? []));
    for (const file of input.files) body.append("files", file, file.name);
    return apiRequest<AdminAssignmentDetail>(path, { method: "POST", body });
  },
};

export function formatAssignmentDate(value: string) {
  return new Intl.DateTimeFormat("zh-CN", {
    timeZone: "Asia/Shanghai",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(value));
}

export function assignmentStatusLabel(status?: string) {
  switch (status) {
    case "overdue": return "已逾期";
    case "submitted": return "已提交";
    case "graded": return "已批改";
    case "passed": return "已通过";
    case "needs_redo": return "需重做";
    default: return "待提交";
  }
}

export function assignmentPublicationStatusLabel(status?: string) {
  return status === "withdrawn" ? "已撤回" : "已发布";
}

export function assignmentDecisionLabel(decision?: string) {
  if (decision === "passed") return "已通过";
  if (decision === "needs_redo") return "需重做";
  return "待批改";
}