import { BrandLoader } from "~/components/brand-loader";
import { lazy, Suspense, useEffect, useLayoutEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { Link, useOutletContext, useSearchParams } from "react-router";

import { FileUploadField, type FileUploadStatus } from "~/components/file-upload-field";
import { Notify } from "~/components/notify";
import { ModalShell } from "~/components/modal-shell";
import { AssignmentOverview } from "./assignment-overview";
import type { DashboardLayoutOutletContext } from "~/routes/dashboard/layout";
import { ApiError } from "~/lib/api-client";
import { assignmentClient, assignmentPublicationStatusLabel, formatAssignmentDate, type Assignment, type AssignmentInput, type AssignmentMaterialFile, type AssignmentCohortOption, type AssignmentMemberOption } from "~/lib/assignment-client";
import {
  assignmentDeadlineForShortcut,
  assignmentDeadlineIsFuture,
  assignmentDeadlineShortcuts,
  assignmentDeadlineToISOString,
  shanghaiDateTimeLocal,
  type AssignmentDeadlineShortcut,
} from "~/lib/assignment-deadline";
import { formatAssignmentMaterialSize, validateAssignmentMaterialSelection } from "~/lib/assignment-materials";
import { useAssignmentGroups } from "~/lib/use-assignment-groups";
import "./assignment-management.css";

export function meta() {
  return [{ title: "作业管理 | TARSGO" }];
}

type Draft = Omit<AssignmentInput, "dueAt"> & { dueAt: string };

const emptyDraft = (groupId: number): Draft => ({
  groupId,
  title: "",
  description: "",
  dueAt: assignmentDeadlineForShortcut(new Date(), 7),
  attachmentRequirements: "",
  isGroupWide: false,
  targetUserIds: [],
  cohortFormIds: [],
});
const fieldClass = "admin-field w-full";
const AssignmentReview = lazy(() => import("./assignment-submissions").then((module) => ({ default: module.AssignmentReview })));

function requestInput(draft: Draft): AssignmentInput {
  const dueAt = assignmentDeadlineToISOString(draft.dueAt);
  if (!dueAt || !assignmentDeadlineIsFuture(draft.dueAt, new Date())) {
    throw new Error("截止时间必须晚于当前北京时间。");
  }
  return { ...draft, dueAt, targetUserIds: draft.targetUserIds };
}

function asDraft(item: Assignment): Draft {
  return {
    groupId: item.groupId,
    title: item.title,
    description: item.description,
    dueAt: shanghaiDateTimeLocal(item.dueAt),
    attachmentRequirements: item.attachmentRequirements,
    isGroupWide: item.isGroupWide,
    targetUserIds: [],
    cohortFormIds: item.cohortFormIds ?? [],
  };
}

function RecipientPicker({ members, selected, onChange, disabled, drawer = false, loading = false }: { members: AssignmentMemberOption[] | null; selected: number[]; onChange: (ids: number[]) => void; disabled: boolean; drawer?: boolean; loading?: boolean }) {
  const [search, setSearch] = useState("");
  const query = search.trim().toLowerCase();
  const visible = (members ?? []).filter((member) => !query || member.name.toLowerCase().includes(query) || String(member.userId).includes(query));
  return <fieldset className="grid gap-2" disabled={disabled}>
    <legend className={drawer ? "sr-only" : "admin-field-label"}>补充成员{drawer ? "" : `（已选 ${selected.length} 人）`}</legend>
    <input className={fieldClass} data-modal-initial-focus={drawer ? "" : undefined} aria-label="搜索补充成员" placeholder="搜索姓名或编号" value={search} onChange={(event) => setSearch(event.target.value)} />
    {loading ? <BrandLoader label="正在加载成员" size="sm" /> : members !== null ? <div className={drawer ? "divide-y divide-[var(--admin-border-subtle)]" : "max-h-40 overflow-y-auto rounded-lg border border-[var(--admin-border-subtle)] px-3"}>
      {visible.length ? visible.map((member) => <label key={member.userId} className={drawer ? "flex min-h-10 cursor-pointer items-center gap-3 px-2 py-2 text-sm hover:bg-[var(--admin-hover-overlay)] has-[:checked]:bg-[var(--admin-surface-subtle)]" : "flex items-center gap-2 py-2 text-sm"}>
        <input type="checkbox" checked={selected.includes(member.userId)} onChange={(event) => onChange(event.target.checked ? [...selected, member.userId] : selected.filter((id) => id !== member.userId))} />
        {member.name} <span className="text-xs text-[var(--admin-muted)]">#{member.userId}</span>
      </label>) : <p className="py-2 text-sm text-[var(--admin-muted)]">无匹配成员</p>}
    </div> : null}
  </fieldset>;
}

export default function AssignmentManagementRoute() {
  const { currentUser, groupResolution } = useOutletContext<DashboardLayoutOutletContext>();
  const [searchParams, setSearchParams] = useSearchParams();
  const isSuperAdmin = currentUser.role.name === "super_admin";
  const requestedView = searchParams.get("view");
  const view = requestedView === "list" || requestedView === "review" ? requestedView : isSuperAdmin ? "overview" : "review";
  const { assignmentGroups, error: groupError, loading: groupsLoading } = useAssignmentGroups(currentUser.id, currentUser.role.name, groupResolution?.groups);
  const requestedGroupId = Number(searchParams.get("groupId"));
  const selectedGroupId = assignmentGroups.some((group) => group.groupId === requestedGroupId) ? requestedGroupId : 0;
  const groupId = selectedGroupId || assignmentGroups[0]?.groupId || 0;
  const [items, setItems] = useState<Assignment[]>([]);
  const [cohorts, setCohorts] = useState<AssignmentCohortOption[] | null>(null);
  const [recipientAssignment, setRecipientAssignment] = useState<Assignment | null>(null);
  const [extraMembers, setExtraMembers] = useState<AssignmentMemberOption[] | null>(null);
  const [appendIds, setAppendIds] = useState<number[]>([]);
  const [draft, setDraft] = useState<Draft>(() => emptyDraft(0));
  const [quickDeadline, setQuickDeadline] = useState<AssignmentDeadlineShortcut | null>("seven-days");
  const [editing, setEditing] = useState<Assignment | null>(null);
  const [composerOpen, setComposerOpen] = useState(false);
  const [existingMaterials, setExistingMaterials] = useState<AssignmentMaterialFile[]>([]);
  const [pendingMaterials, setPendingMaterials] = useState<File[]>([]);
  const [loading, setLoading] = useState(false);
  const [loadingEdit, setLoadingEdit] = useState(false);
  const [saving, setSaving] = useState(false);
  const [reconciling, setReconciling] = useState(false);
  const [uploadProgress, setUploadProgress] = useState<number | null>(null);
  const [materialsUploadStatus, setMaterialsUploadStatus] = useState<FileUploadStatus>("pending");
  const [publishStage, setPublishStage] = useState<"idle" | "saving" | "uploading" | "failed">("idle");
  const [publishCanCancel, setPublishCanCancel] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [feishuBinding, setFeishuBinding] = useState<{ accountId: number; bound: boolean; appId: string } | null>(null);
  const [feishuPanelAccount, setFeishuPanelAccount] = useState(0);
  const [feishuCommand, setFeishuCommand] = useState("");
  const [feishuBusy, setFeishuBusy] = useState(false);
  const [feishuError, setFeishuError] = useState("");
  const [feishuNotice, setFeishuNotice] = useState("");
  const [reconcileProgress, setReconcileProgress] = useState("");
  const publishRequestID = useRef<string | null>(null);
  const activePublishCancel = useRef<(() => void) | null>(null);
  useEffect(() => () => activePublishCancel.current?.(), []);
  const editRequestID = useRef(0);
  const composerOpener = useRef<HTMLButtonElement | null>(null);
  const publishButton = useRef<HTMLButtonElement>(null);
  const editorHeading = useRef<HTMLHeadingElement>(null);
  const currentAccountID = useRef(currentUser.id);
  currentAccountID.current = currentUser.id;
  const feishuBound = feishuBinding?.accountId === currentUser.id && feishuBinding.bound;
  const feishuBotURL = feishuBinding?.accountId === currentUser.id && feishuBinding.appId
    ? `https://applink.feishu.cn/client/bot/open?appId=${encodeURIComponent(feishuBinding.appId)}` : "";
  const cohortRecipients = useMemo(() => {
    const selected = new Set(draft.cohortFormIds);
    return [...new Map((cohorts ?? []).filter((cohort) => selected.has(cohort.formId))
      .flatMap((cohort) => cohort.members.map((member) => [member.userId, member] as const))).values()];
  }, [cohorts, draft.cohortFormIds]);
  const cohortIds = new Set(cohortRecipients.map((member) => member.userId));
  const recipients = [...new Map([...cohortRecipients, ...(extraMembers ?? []).filter((member) => draft.targetUserIds.includes(member.userId))].map((member) => [member.userId, member])).values()];
  const selectingNewRecipients = composerOpen && !editing;
  useEffect(() => {
    if (!groupId || view !== "list" || (!selectingNewRecipients && !recipientAssignment)) return;
    let active = true;
    setExtraMembers(null);
    Promise.all([assignmentClient.listGroupMembers(groupId), recipientAssignment ? assignmentClient.getAdmin(recipientAssignment.id) : Promise.resolve(null)])
      .then(([members, detail]) => {
        if (!active) return;
        const assigned = new Set(detail?.members.map((member) => member.userId) ?? []);
        setExtraMembers(members.filter((member) => !member.formerMember && !assigned.has(member.userId)));
      }).catch((cause: unknown) => {
        if (active) setError(cause instanceof Error ? cause.message : "成员加载失败");
      });
    return () => { active = false; };
  }, [groupId, currentUser.id, view, selectingNewRecipients, recipientAssignment]);

  useLayoutEffect(() => {
    if (view !== "list") {
      if (!composerOpen) composerOpener.current = null;
      return;
    }
    if (composerOpen) {
      editorHeading.current?.focus();
    } else if (composerOpener.current) {
      const opener = composerOpener.current;
      composerOpener.current = null;
      if (document.activeElement === document.body) {
        (opener.isConnected && !opener.disabled ? opener : publishButton.current)?.focus();
      }
    }
  }, [composerOpen, view]);

  useEffect(() => {
    if (!groupId || view !== "list") return;
    let active = true;
    setLoading(true);
    setError("");
    setItems([]);
    setCohorts(null);
    assignmentClient.listAdmin(groupId)
      .then((assignments) => {
        if (!active) return;
        setItems(assignments);
        setDraft((current) => ({ ...current, groupId }));
      })
      .catch((cause: unknown) => {
        if (active) setError(cause instanceof Error ? cause.message : "作业数据加载失败");
      })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [groupId, currentUser.id, view]);

  useEffect(() => {
    if (!groupId || view !== "list" || !composerOpen || editing) return;
    let active = true;
    setCohorts(null);
    assignmentClient.listCohorts(groupId)
      .then((options) => {
        if (!active) return;
        setCohorts(options);
        setDraft((current) => current.cohortFormIds.length || options.length === 0
          ? current : { ...current, cohortFormIds: [options[0].formId] });
      })
      .catch((cause: unknown) => {
        if (!active) return;
        setCohorts([]);
        setError(cause instanceof Error ? cause.message : "纳新届次加载失败");
      });
    return () => { active = false; };
  }, [groupId, currentUser.id, view, composerOpen, editing]);

  useEffect(() => {
    let active = true;
    setFeishuBinding(null);
    setFeishuPanelAccount(0);
    setFeishuCommand("");
    setFeishuBusy(false);
    setFeishuError("");
    setFeishuNotice("");
    assignmentClient.feishuBindingStatus()
      .then(({ bound, appId }) => { if (active) setFeishuBinding({ accountId: currentUser.id, bound, appId }); })
      .catch((cause: unknown) => { if (active) setFeishuError(cause instanceof Error ? cause.message : "获取飞书状态失败"); });
    return () => { active = false; };
  }, [currentUser.id]);

  // Check the actual website binding when the administrator returns from Feishu.
  // Focus and visibility events cover both the desktop client and mobile app.
  useEffect(() => {
    if (feishuPanelAccount !== currentUser.id || !feishuCommand) return;
    let checking = false;
    const onReturn = () => {
      if (checking || document.visibilityState !== "visible") return;
      checking = true;
      void checkFeishuBinding(true).finally(() => { checking = false; });
    };
    window.addEventListener("focus", onReturn);
    document.addEventListener("visibilitychange", onReturn);
    return () => {
      window.removeEventListener("focus", onReturn);
      document.removeEventListener("visibilitychange", onReturn);
    };
  }, [currentUser.id, feishuPanelAccount, feishuCommand]);

  async function startFeishuBinding() {
    const accountId = currentUser.id;
    setFeishuPanelAccount(accountId);
    setFeishuBusy(true);
    setFeishuCommand("");
    setFeishuError("");
    setFeishuNotice("");
    try {
      const { code } = await assignmentClient.createFeishuLinkCode();
      if (currentAccountID.current === accountId) setFeishuCommand(`绑定 ${code}`);
    } catch (cause) {
      if (currentAccountID.current === accountId) setFeishuError(cause instanceof Error ? cause.message : "生成绑定码失败");
    } finally {
      if (currentAccountID.current === accountId) setFeishuBusy(false);
    }
  }

  async function copyFeishuCommand() {
    try {
      await navigator.clipboard.writeText(feishuCommand);
      setFeishuNotice("命令已复制，在机器人私聊粘贴发送即可。");
      setFeishuError("");
    } catch {
      setFeishuError("复制失败，请手动选择上方命令。");
    }
  }

  async function checkFeishuBinding(silent = false) {
    const accountId = currentUser.id;
    if (!silent) setFeishuBusy(true);
    setFeishuError("");
    if (!silent) setFeishuNotice("");
    try {
      const { bound, appId } = await assignmentClient.feishuBindingStatus();
      if (currentAccountID.current !== accountId) return;
      setFeishuBinding({ accountId, bound, appId });
      if (bound) {
        setFeishuPanelAccount(0);
        setFeishuCommand("");
        setFeishuNotice("");
      } else if (!silent) {
        setFeishuNotice("尚未绑定，请先在机器人私聊发送绑定命令。");
      }
    } catch (cause) {
      if (currentAccountID.current === accountId) setFeishuError(cause instanceof Error ? cause.message : "检查绑定状态失败");
    } finally {
      if (!silent && currentAccountID.current === accountId) setFeishuBusy(false);
    }
  }

  function resetDraft(nextGroupID = groupId) {
    editRequestID.current += 1;
    setEditing(null);
    setRecipientAssignment(null);
    setAppendIds([]);
    setComposerOpen(false);
    setDraft(emptyDraft(nextGroupID));
    setQuickDeadline("seven-days");
    setExistingMaterials([]);
    setPendingMaterials([]);
    setMaterialsUploadStatus("pending");
    setLoadingEdit(false);
    setUploadProgress(null);
    setPublishStage("idle");
    setPublishCanCancel(false);
    publishRequestID.current = null;
    activePublishCancel.current = null;
  }

  function editAssignment(item: Assignment, opener: HTMLButtonElement) {
    composerOpener.current = opener;
    const activeRequest = ++editRequestID.current;
    setRecipientAssignment(null);
    setAppendIds([]);
    setEditing(item);
    setComposerOpen(true);
    setDraft(asDraft(item));
    setQuickDeadline(null);
    setExistingMaterials([]);
    setPendingMaterials([]);
    setError("");
    setNotice("");
    setLoadingEdit(true);
    void assignmentClient.getAdmin(item.id).then((detail) => {
      if (editRequestID.current !== activeRequest) return;
      setDraft((current) => ({ ...current, targetUserIds: detail.assignment.cohortFormIds?.length ? [] : detail.members.map((member) => member.userId) }));
      setExistingMaterials(detail.assignment.materialFiles ?? []);
    }).catch((cause: unknown) => {
      if (editRequestID.current === activeRequest) setError(cause instanceof Error ? cause.message : "作业资料加载失败");
    }).finally(() => {
      if (editRequestID.current === activeRequest) setLoadingEdit(false);
    });
  }

  function updateDeadline(value: string) {
    setDraft((current) => ({ ...current, dueAt: value }));
    setQuickDeadline(null);
  }

  async function appendRecipients() {
    if (!recipientAssignment || !appendIds.length) return;
    setSaving(true); setError(""); setNotice("");
    try {
      const saved = await assignmentClient.addRecipients(recipientAssignment.id, appendIds);
      setItems((current) => current.map((item) => item.id === saved.id ? saved : item));
      setRecipientAssignment(null);
      setAppendIds([]);
      setNotice("作业成员已补充。");
    } catch (cause: unknown) {
      setError(cause instanceof Error ? cause.message : "补充作业成员失败");
    } finally { setSaving(false); }
  }

  async function refresh() {
    if (!groupId) return;
    setItems(await assignmentClient.listAdmin(groupId));
  }

  async function reconcileFeishuBoard() {
    if (!window.confirm("从网站重新核对当前管理员有权管理的全部作业和提交历史，并修复飞书看板。可能需要几分钟，不会修改网站成绩。继续吗？")) return;
    setReconciling(true);
    setError("");
    setNotice("");
    setReconcileProgress("正在读取网站作业和提交记录…");
    try {
      const assignments = await assignmentClient.listAdmin();
      const targets: { assignmentId: number; memberId: number }[] = [];
      let failed = 0;
      for (const item of assignments) {
        try {
          const detail = await assignmentClient.getAdmin(item.id);
          for (const member of detail.members) {
            if (member.latestSubmission) targets.push({ assignmentId: item.id, memberId: member.userId });
          }
        } catch {
          failed++;
        }
      }

      let created = 0;
      let updated = 0;
      for (let index = 0; index < targets.length; index++) {
        const target = targets[index];
        setReconcileProgress(`正在修复飞书看板 ${index + 1}/${targets.length}…`);
        try {
          const result = await assignmentClient.reconcileBitable(target.assignmentId, target.memberId);
          created += result.created;
          updated += result.updated;
          failed += result.failed;
        } catch {
          failed++;
        }
      }
      const summary = `飞书看板对账完成：新增 ${created} 条、更新 ${updated} 条；失败 ${failed} 项。`;
      if (failed > 0) setError(summary);
      else setNotice(summary);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "飞书看板对账失败");
    } finally {
      setReconciling(false);
      setReconcileProgress("");
    }
  }

  async function changePublicationStatus(item: Assignment, status: "published" | "withdrawn") {
    const action = status === "withdrawn" ? "撤回" : "重新发布";
    const message = status === "withdrawn"
      ? `确定撤回「${item.title}」？成员将不能继续提交，历史记录会保留。`
      : `确定重新发布「${item.title}」？历史记录保留；全组作业继续按当前成员生效。`;
    if (!window.confirm(message)) return;
    setSaving(true); setError(""); setNotice("");
    try {
      const updated = await assignmentClient.setPublicationStatus(item.id, status);
      setItems((current) => current.map((entry) => entry.id === item.id ? updated : entry));
      setNotice(status === "withdrawn" ? "作业已撤回，历史记录已保留。" : "作业已重新发布。");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : `${action}作业失败`);
    } finally { setSaving(false); }
  }

  async function deleteAssignment(item: Assignment) {
    if (!item.canDelete || !window.confirm(`确定永久删除「${item.title}」？仅删除没有提交、审核、技能关联及成长依据的作业。`)) return;
    setSaving(true); setError(""); setNotice("");
    try {
      await assignmentClient.delete(item.id);
      setItems((current) => current.filter((entry) => entry.id !== item.id));
      setNotice("无历史记录的作业已删除。");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "删除作业失败");
    } finally { setSaving(false); }
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    setError("");
    setNotice("");
    try {
      const input = requestInput({ ...draft, groupId, targetUserIds: editing ? draft.targetUserIds : draft.targetUserIds.filter((id) => !cohortIds.has(id)) });
      const wasEditing = Boolean(editing);
      const uploadingMaterials = pendingMaterials.length > 0;

      if (!wasEditing && uploadingMaterials) {
        setPublishStage("saving");
        setPublishCanCancel(false);
        if (!publishRequestID.current) publishRequestID.current = crypto.randomUUID();
        await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
        setPublishStage("uploading");
        setUploadProgress(0);
        setMaterialsUploadStatus("uploading");
        let commitStarted = false;
        const request = assignmentClient.publishWithMaterials(
          input,
          pendingMaterials,
          publishRequestID.current,
          setUploadProgress,
          () => { commitStarted = true; setPublishStage("saving"); setMaterialsUploadStatus("uploaded"); },
        );
        activePublishCancel.current = request.cancel;
        try {
          const result = await request.promise;
          activePublishCancel.current = null;
          setItems((current) => [result.assignment, ...current.filter((item) => item.id !== result.assignment.id)]);
          setExistingMaterials(result.materialFiles);
          setPendingMaterials([]);
          setMaterialsUploadStatus("pending");
          setNotice("作业及教学资料已完整发布。");
          resetDraft();
          try {
            await refresh();
          } catch (cause) {
            const detail = cause instanceof Error ? cause.message : "请重新加载页面。";
            setError(`作业已完整发布，但列表刷新失败：${detail}；作业仍显示在当前列表中。`);
          }
          return;
        } catch (cause) {
          activePublishCancel.current = null;
          setPublishStage("failed");
          setMaterialsUploadStatus("failed");
          const status = cause instanceof ApiError ? cause.status : 0;
          const definitelyNotPublished = !commitStarted || (status >= 400 && status < 500 && status !== 409);
          setPublishCanCancel(definitelyNotPublished);
          const detail = cause instanceof Error ? cause.message : "请重试发布。";
          setError(definitelyNotPublished
            ? `发布失败，作业未开放给成员：${detail} 可使用相同资料重试，或取消发布。`
            : `发布结果待确认：${detail} 请使用相同资料安全重试，以核对是否已完成发布。`);
          return;
        } finally {
          setUploadProgress(null);
        }
      }

      const saved = editing
        ? await assignmentClient.update(editing.id, input)
        : await assignmentClient.create(input);
      setItems((current) => wasEditing
        ? current.map((item) => item.id === saved.id ? saved : item)
        : [saved, ...current.filter((item) => item.id !== saved.id)]);
      if (!wasEditing && pendingMaterials.length > 0) setEditing(saved);
      if (pendingMaterials.length > 0) {
        setUploadProgress(0);
        setMaterialsUploadStatus("uploading");
        try {
          setPublishStage("uploading");
          const request = assignmentClient.uploadMaterialFiles(saved.id, pendingMaterials, setUploadProgress, () => { setPublishStage("saving"); setMaterialsUploadStatus("uploaded"); });
          activePublishCancel.current = request.cancel;
          const materialFiles = await request.promise;
          setExistingMaterials(materialFiles);
          setPendingMaterials([]);
          setMaterialsUploadStatus("pending");
          setEditing(saved);
        } catch (cause) {
          setMaterialsUploadStatus("failed");
          const detail = cause instanceof Error ? cause.message : "请稍后重试。";
          setEditing(saved);
          setError(`作业已保存，教学资料上传失败：${detail} 可在当前表单重试。`);
          return;
        } finally {
          activePublishCancel.current = null;
          setPublishStage("idle");
          setUploadProgress(null);
        }
      }
      setNotice(uploadingMaterials ? "作业及教学资料已保存。" : wasEditing ? "作业已更新。" : "作业已发布。");
      resetDraft();
      try {
        await refresh();
      } catch (cause) {
        const detail = cause instanceof Error ? cause.message : "请重新加载页面。";
        setError(`作业已保存，但列表刷新失败：${detail}；已保存的作业仍显示在当前列表中。`);
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "保存作业失败");
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className="admin-design assignment-management space-y-5" aria-labelledby="assignment-management-title">
      <header className="admin-page-header assignment-management__header flex flex-wrap items-center justify-between gap-3">
        <h1 id="assignment-management-title" className="admin-page-title">作业管理</h1>
        <div className="assignment-management__header-actions">
        {groupsLoading ? <BrandLoader label="正在加载组别" size="sm" /> : assignmentGroups.length > 1 ? <label className="admin-field-label assignment-management__group-select">组别<select className="admin-field w-full"
          value={view === "overview" ? selectedGroupId : groupId} disabled={saving || publishStage !== "idle"}
          onChange={(event) => { const nextGroupID = Number(event.target.value); resetDraft(nextGroupID); setSearchParams(nextGroupID ? { view, groupId: String(nextGroupID) } : { view }, { replace: true }); }}>
          {view === "overview" ? <option value={0}>全部组别</option> : null}
          {assignmentGroups.map((group) => <option key={group.groupId} value={group.groupId}>{group.name}</option>)}
        </select></label> : assignmentGroups[0] ? <p className="text-sm text-[var(--admin-muted)]">{assignmentGroups[0].name}</p> : null}
        {view !== "overview" && feishuBinding?.accountId === currentUser.id ? feishuBound
          ? <span className="text-sm text-[var(--admin-muted)]">飞书已绑定</span>
          : feishuPanelAccount !== currentUser.id ? <button type="button" className="admin-button admin-button--secondary" onClick={() => void startFeishuBinding()} disabled={feishuBusy}>绑定飞书</button> : null
          : feishuError ? <button type="button" className="admin-button admin-button--quiet" disabled={feishuBusy} onClick={() => void checkFeishuBinding()}>重试飞书状态</button> : null}
        {!composerOpen && view !== "overview" ? <button ref={publishButton} type="button" className="admin-button admin-button--primary" onClick={(event) => { composerOpener.current = event.currentTarget; resetDraft(); setComposerOpen(true); setSearchParams({ view: "list", groupId: String(groupId) }); }} disabled={!groupId || Boolean(groupError)}>发布作业</button> : null}
        </div>
      </header>
      {view !== "overview" && feishuPanelAccount === currentUser.id && !feishuBound ? <section className="admin-panel space-y-3" aria-label="飞书账号绑定">
        <div className="flex items-center justify-between gap-3">
          <strong className="text-[var(--admin-text)]">绑定飞书账号</strong>
          <button type="button" className="admin-button admin-button--quiet admin-button--small" onClick={() => setFeishuPanelAccount(0)}>收起</button>
        </div>
        {feishuCommand ? <>
          <p className="text-sm text-[var(--admin-muted)]">将以下命令发送给飞书「吉甲大师作业助手」，绑定码 10 分钟内有效。</p>
          <code className="block break-all rounded-lg bg-[var(--admin-surface-subtle)] p-3 text-sm text-[var(--admin-text)]">{feishuCommand}</code>
          <div className="flex flex-wrap gap-2">
            {feishuBotURL
              ? <a className="admin-button admin-button--primary admin-button--small" href={feishuBotURL} target="_blank" rel="noopener noreferrer" onClick={() => void copyFeishuCommand()}>复制命令并打开飞书</a>
              : <button type="button" className="admin-button admin-button--primary admin-button--small" onClick={() => void copyFeishuCommand()}>复制绑定命令</button>}
            <button type="button" className="admin-button admin-button--quiet admin-button--small" disabled={feishuBusy} onClick={() => void startFeishuBinding()}>重新生成</button>
          </div>
        </> : !feishuBusy && feishuError ? <button type="button" className="admin-button admin-button--secondary admin-button--small" onClick={() => void startFeishuBinding()}>重新生成绑定码</button> : null}
        {feishuBusy ? <p role="status" className="text-sm text-[var(--admin-muted)]">正在处理…</p> : null}
        {feishuNotice ? <p role="status" className="text-sm text-[var(--admin-muted)]">{feishuNotice}</p> : null}
        {feishuError ? <p role="alert" className="text-sm text-[var(--admin-danger)]">{feishuError}</p> : null}
      </section> : null}
      {groupError ? <div role="alert" className="admin-notice admin-notice--error">{groupError}</div> : null}
      {error && !recipientAssignment ? <div role="alert" className="admin-notice admin-notice--error">{error}</div> : null}
      {reconcileProgress ? <div role="status" aria-live="polite" className="admin-notice">{reconcileProgress}</div> : null}
      {notice ? <Notify tone="success" message={notice} onClose={() => setNotice("")} /> : null}

      <nav className="assignment-management__views" aria-label="作业管理视图">
        {isSuperAdmin ? <button type="button" className={view === "overview" ? "is-active" : ""} aria-current={view === "overview" ? "page" : undefined}
          disabled={saving || publishStage !== "idle"} onClick={() => { if (view !== "overview") { resetDraft(); setSearchParams({ view: "overview" }); } }}>跨组概览</button> : null}
        <button type="button" className={view === "review" ? "is-active" : ""} aria-current={view === "review" ? "page" : undefined} disabled={saving || publishStage !== "idle"} onClick={() => { if (view === "review") return; resetDraft(); setSearchParams({ view: "review", groupId: String(groupId) }); }}>批改中心</button>
        <button type="button" className={view === "list" ? "is-active" : ""} aria-current={view === "list" ? "page" : undefined} disabled={saving || publishStage !== "idle"} onClick={() => { if (view !== "list") setSearchParams({ view: "list", groupId: String(groupId) }); }}>作业列表</button>
      </nav>

      {view === "overview" ? <AssignmentOverview accountId={currentUser.id} groups={assignmentGroups} selectedGroupId={selectedGroupId} /> :
       view === "review" ? <Suspense fallback={<BrandLoader label="正在加载批改中心" />}><AssignmentReview key={groupId} groupId={groupId} /></Suspense> : <>
      {composerOpen ? <section className="admin-panel assignment-editor" aria-labelledby="assignment-editor-title">
        <div className="admin-section-heading"><h2 id="assignment-editor-title" ref={editorHeading} tabIndex={-1}>{editing?.submittedCount ? "延长截止时间" : editing ? "编辑作业" : "发布作业"}</h2><button type="button" className="admin-button admin-button--quiet admin-button--small" onClick={() => resetDraft()} disabled={saving}>取消</button></div>
        <form onSubmit={save} className="assignment-editor__form">
          {!editing?.submittedCount ? <label className="admin-field-label assignment-editor__title">标题<input className={fieldClass} required maxLength={120} disabled={saving || publishStage !== "idle"} value={draft.title} onChange={(event) => setDraft({ ...draft, title: event.target.value })} /></label> : null}
          <div className="assignment-editor__deadline">
            <label className="admin-field-label">截止时间（北京时间）<input className={fieldClass} type="datetime-local" required min={editing?.submittedCount ? shanghaiDateTimeLocal(editing.dueAt) : undefined} disabled={saving || publishStage !== "idle"} value={draft.dueAt} onInput={(event) => updateDeadline(event.currentTarget.value)} onChange={(event) => updateDeadline(event.currentTarget.value)} /></label>
            <div className="assignment-deadline-shortcuts" aria-label="快捷截止时间">
              {assignmentDeadlineShortcuts.map((shortcut) => <button key={shortcut.id} type="button" disabled={saving || publishStage !== "idle"} className={`admin-button admin-button--small ${quickDeadline === shortcut.id ? "admin-button--secondary" : "admin-button--quiet"}`} aria-pressed={quickDeadline === shortcut.id} onClick={() => { setDraft((current) => ({ ...current, dueAt: assignmentDeadlineForShortcut(new Date(), shortcut.days) })); setQuickDeadline(shortcut.id); }}>{shortcut.label}</button>)}
            </div>
          </div>
          {!editing?.submittedCount ? <>
          <label className="admin-field-label assignment-editor__description">作业说明<textarea className={fieldClass} required rows={4} maxLength={10000} disabled={saving || publishStage !== "idle"} value={draft.description} onChange={(event) => setDraft({ ...draft, description: event.target.value })} /></label>
          <label className="admin-field-label assignment-editor__requirements">附件要求<input className={fieldClass} maxLength={2000} disabled={saving || publishStage !== "idle"} value={draft.attachmentRequirements} onChange={(event) => setDraft({ ...draft, attachmentRequirements: event.target.value })} /></label>
          <section className="assignment-editor__materials" aria-labelledby="assignment-materials-title">
            <h3 id="assignment-materials-title" className="text-sm font-semibold text-[var(--admin-text)]">教学资料附件</h3>
            <FileUploadField
              label="教学资料附件"
              files={pendingMaterials}
              onFilesChange={(next) => { setPendingMaterials(next); setMaterialsUploadStatus("pending"); setError(""); }}
              multiple
              hint="最多 10 个附件"
              disabled={saving || publishStage !== "idle" || loadingEdit}
              status={materialsUploadStatus}
              progress={uploadProgress}
              validateSelection={(next) => validateAssignmentMaterialSelection(existingMaterials, [], next) || null}
            />
            {existingMaterials.length > 0 ? <ul className="divide-y divide-[var(--admin-border-subtle)] rounded-lg border border-[var(--admin-border-subtle)] px-3">
              {existingMaterials.map((file) => <li key={file.id} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm">
                <a className="min-w-0 break-all text-[var(--admin-warning)] hover:text-[var(--admin-warning)]" href={file.downloadUrl}>{file.fileName}</a>
                <span className="flex items-center gap-2 text-xs text-[var(--admin-muted)]">{formatAssignmentMaterialSize(file.size)}<button type="button" className="admin-button admin-button--quiet" aria-label={`移除${file.fileName}`} disabled={saving || loadingEdit} onClick={() => {
                  if (!editing) return;
                  setSaving(true);
                  setError("");
                  void assignmentClient.removeMaterialFile(editing.id, file.id).then(setExistingMaterials).catch((cause: unknown) => setError(cause instanceof Error ? cause.message : "移除教学资料失败")).finally(() => setSaving(false));
                }}>移除</button></span>
              </li>)}
            </ul> : null}
          </section>
          <fieldset className="assignment-editor__recipients">
            <legend className="admin-field-label">纳新届次</legend>
            {editing ? <p className="text-sm text-[var(--admin-muted)]">
              {editing.cohortFormIds?.length ? `已选择 ${editing.cohortFormIds.length} 个纳新届次。` : "历史作业保留原接收范围，无法通过编辑更改。"}
            </p> : cohorts === null ? <BrandLoader label="正在加载纳新届次" size="sm" /> : cohorts.length === 0
              ? <p className="text-sm text-[var(--admin-muted)]">当前技术组没有可发布作业的已录取届次。</p>
              : <>
                <div className="grid gap-2 sm:grid-cols-2">
                  {cohorts.map((cohort) => <label key={cohort.formId} className="flex items-center gap-2 rounded-lg border border-[var(--admin-border-subtle)] p-3 text-sm">
                    <input type="checkbox" disabled={saving || publishStage !== "idle"} checked={draft.cohortFormIds.includes(cohort.formId)}
                      onChange={() => setDraft((current) => ({ ...current, cohortFormIds: current.cohortFormIds.includes(cohort.formId)
                        ? current.cohortFormIds.filter((id) => id !== cohort.formId)
                        : [...current.cohortFormIds, cohort.formId] }))} />
                    <span className="min-w-0 flex-1">{cohort.title} <span className="text-xs text-[var(--admin-muted)]">#{cohort.formId}</span></span>
                    <span className="shrink-0 text-xs text-[var(--admin-muted)]">{cohort.members.length} 人</span>
                  </label>)}
                </div>
                <p className="text-sm text-[var(--admin-muted)]">接收 {recipients.length} 人</p>
                {recipients.length > 0 ? <details className="text-sm text-[var(--admin-muted)]">
                  <summary className="cursor-pointer">查看接收名单</summary>
                  <ul className="mt-2 max-h-40 overflow-y-auto">{recipients.map((member) => <li key={member.userId} className="py-1">{member.name} #{member.userId}</li>)}</ul>
                </details> : null}
              </>}
          </fieldset>
          {!editing && extraMembers !== null ? <RecipientPicker members={extraMembers.filter((member) => !cohortIds.has(member.userId))} selected={draft.targetUserIds.filter((id) => !cohortIds.has(id))} onChange={(ids) => setDraft((current) => ({ ...current, targetUserIds: [...current.targetUserIds.filter((id) => cohortIds.has(id)), ...ids] }))} disabled={saving || publishStage !== "idle"} /> : null}
          </> : null}
          <div className="assignment-editor__actions"><button type="submit" className="admin-button admin-button--primary" disabled={saving || loadingEdit || !groupId || (!editing && (cohorts === null || extraMembers === null || recipients.length === 0 || draft.cohortFormIds.length === 0))}>{saving ? publishStage === "saving" ? uploadProgress !== null ? "服务器处理中…" : "保存作业信息中…" : uploadProgress === null ? "正在上传教学资料…" : `正在上传教学资料 ${uploadProgress}%` : editing?.submittedCount ? "延长截止时间" : editing ? "保存修改" : publishStage === "failed" ? "重试发布" : "发布作业"}</button>{saving && publishStage === "uploading" ? <button type="button" className="admin-button admin-button--quiet" onClick={() => activePublishCancel.current?.()}>停止上传</button> : null}{publishStage === "failed" && publishCanCancel ? <button type="button" className="admin-button admin-button--quiet" onClick={() => { setError(""); resetDraft(); }}>取消发布</button> : null}</div>
        </form>
      </section> : null}

      {recipientAssignment ? <ModalShell placement="right" title="补充成员" description={recipientAssignment.title} closeDisabled={saving}
        onClose={() => { setRecipientAssignment(null); setAppendIds([]); setError(""); }}
        footer={<div className="flex flex-wrap items-center justify-between gap-3"><span role="status" className="text-sm text-[var(--admin-muted)]">已选 {appendIds.length} 人</span><button type="button" className="admin-button admin-button--primary" disabled={saving || extraMembers === null || appendIds.length === 0} onClick={() => void appendRecipients()}>{saving ? "正在补充…" : "确认补充"}</button></div>}>
        <div className="space-y-3">
          {error ? <div role="alert" className="admin-notice admin-notice--error">{error}</div> : null}
          <RecipientPicker drawer loading={extraMembers === null && !error} members={extraMembers} selected={appendIds} onChange={setAppendIds} disabled={saving} />
        </div>
      </ModalShell> : null}
      <section className="admin-panel assignment-list" aria-labelledby="assignment-list-title">
        <div className="admin-section-heading"><h2 id="assignment-list-title">本组作业</h2></div>
        {loading && !items.length ? <BrandLoader label="正在加载作业" /> : null}
        {!groupsLoading && groupId > 0 && !loading && !error && !groupError && items.length === 0 ? <p className="py-4 text-sm text-[var(--admin-muted)]">本组尚未发布作业。</p> : null}
        <div className="assignment-list__items">{items.map((item) => <article key={item.id} className="assignment-list__item">
          <div className="assignment-list__summary"><div className="assignment-list__title"><h3>{item.title}</h3><span className={`rounded-full border px-2 py-0.5 text-xs ${item.publicationStatus === "withdrawn" ? "border-[var(--admin-border)] text-[var(--admin-muted)]" : "border-[var(--admin-success-border)] text-[var(--admin-success)]"}`}>{assignmentPublicationStatusLabel(item.publicationStatus)}</span></div><p>截止 {formatAssignmentDate(item.dueAt)} · {item.cohortFormIds?.length ? `纳新届次 ×${item.cohortFormIds.length}` : item.isGroupWide ? "历史全组（实时）" : "历史指定成员"} · 接收 {item.targetCount} 人 · 已提交 {item.submittedCount}/{item.targetCount} · 已通过 {item.passedCount}</p></div>
          <div className="assignment-list__actions">{item.publicationStatus === "published" && !item.isGroupWide ? <button type="button" className="admin-button admin-button--quiet admin-button--small" disabled={saving || publishStage !== "idle"} onClick={(event) => { event.currentTarget.focus({ preventScroll: true }); resetDraft(); setExtraMembers(null); setError(""); setNotice(""); setRecipientAssignment(item); }}>补充成员</button> : null}<Link to={`/dashboard/admin/training/assignments?view=review&groupId=${groupId}&assignmentId=${item.id}`} className="admin-button admin-button--secondary admin-button--small">查看批改</Link><button type="button" className="admin-button admin-button--quiet admin-button--small" disabled={saving} onClick={(event) => editAssignment(item, event.currentTarget)}>{item.submittedCount > 0 ? "延长截止" : "编辑"}</button>{item.publicationStatus === "withdrawn" ? <button type="button" className="admin-button admin-button--quiet admin-button--small" disabled={saving} onClick={() => void changePublicationStatus(item, "published")}>重新发布</button> : <button type="button" className="admin-button admin-button--quiet admin-button--small" disabled={saving} onClick={() => void changePublicationStatus(item, "withdrawn")}>撤回</button>}{item.canDelete ? <button type="button" className="admin-button admin-button--quiet admin-button--small text-[var(--admin-danger)]" disabled={saving} onClick={() => void deleteAssignment(item)}>删除</button> : item.publicationStatus === "withdrawn" ? <span className="assignment-list__retained">历史或技能关联已保留</span> : null}</div>
        </article>)}</div>
        <details className="mt-4 border-t border-[var(--admin-border-subtle)] pt-3 text-sm text-[var(--admin-muted)]">
          <summary className="w-fit cursor-pointer">维护操作</summary>
          <button type="button" className="admin-button admin-button--quiet admin-button--small mt-2" onClick={() => void reconcileFeishuBoard()} disabled={reconciling || saving || publishStage !== "idle" || Boolean(groupError)}>{reconciling ? "正在对账…" : "修复飞书看板"}</button>
        </details>
      </section>
      </>}
    </section>
  );
}