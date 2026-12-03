import { useEffect, useState } from "react";
import { listAdminUserGroupOptions, type AdminUserGroupOption } from "~/lib/admin-user-groups-client";
import { resolveCustomEmailRecipients, sendCustomEmail, listCustomEmailHistory, type CustomEmailRecipient, type CustomRecipientPreview, type CustomEmailResult } from "~/lib/email-management-client";

type Mode = "email" | "student" | "group";
type Attempt = { recipient: CustomEmailRecipient; result?: CustomEmailResult; error?: string };

function readImage(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("无法读取图片"));
    reader.onload = () => resolve(String(reader.result).split(",")[1]);
    reader.readAsDataURL(file);
  });
}

function personalize(text: string, recipient?: CustomEmailRecipient) {
  return text.replaceAll("{{name}}", recipient?.name || "同学");
}

export function CustomEmailComposer({ configured }: { configured: boolean }) {
  const [mode, setMode] = useState<Mode>("student");
  const [values, setValues] = useState("");
  const [groups, setGroups] = useState<AdminUserGroupOption[]>([]);
  const [groupIDs, setGroupIDs] = useState<string[]>([]);
  const [preview, setPreview] = useState<CustomRecipientPreview | null>(null);
  const [choices, setChoices] = useState<Record<number, string>>({});
  const [subject, setSubject] = useState("");
  const [body, setBody] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [imageURL, setImageURL] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [attempts, setAttempts] = useState<Attempt[]>([]);
  const [requestId, setRequestId] = useState("");
  const [history, setHistory] = useState<CustomEmailResult[] | null>(null);
  const [historyError, setHistoryError] = useState("");
  const locked = busy || !!requestId;

  useEffect(() => {
    if (mode !== "group") return;
    let cancelled = false;
    listAdminUserGroupOptions().then(items => {
      if (!cancelled) setGroups(items.filter(group => group.status === 1));
    }).catch(e => { if (!cancelled) setError(e instanceof Error ? e.message : "组别加载失败"); });
    return () => { cancelled = true; };
  }, [mode]);

  useEffect(() => {
    if (!file) { setImageURL(""); return; }
    const url = URL.createObjectURL(file);
    setImageURL(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);

  function clearPreview() {
    setPreview(null);
    setChoices({});
    setError("");
  }

  async function resolve() {
    setBusy(true);
    clearPreview();
    try {
      const input = mode === "group" ? groupIDs : values.split(/[\s,，;；]+/).filter(Boolean);
      setPreview(await resolveCustomEmailRecipients(mode, input));
    } catch (e) { setError(e instanceof Error ? e.message : "匹配失败"); }
    finally { setBusy(false); }
  }

  const selected = new Map<string, CustomEmailRecipient>();
  for (const recipient of preview?.recipients ?? []) selected.set(recipient.email.toLowerCase(), recipient);
  preview?.issues.forEach((issue, index) => {
    const choice = issue.candidates?.find(candidate => String(candidate.userId) === choices[index]);
    if (choice) selected.set(choice.email.toLowerCase(), choice);
  });
  const recipients = [...selected.values()];
  const allIssuesResolved = preview?.issues.every((_, index) => !!choices[index]) ?? false;
  const canSend = configured && !!preview && allIssuesResolved && recipients.length > 0 && recipients.length <= 300 && subject.trim() && body.trim() && !locked;

  async function refreshHistory() {
    try { setHistory(await listCustomEmailHistory()); setHistoryError(""); }
    catch (e) { setHistoryError(e instanceof Error ? e.message : "发送记录加载失败"); }
  }

  async function deliver(batch: CustomEmailRecipient[], id: string, existing: Attempt[]) {
    setBusy(true);
    setError("");
    try {
      const image = file ? await readImage(file) : undefined;
      let next = [...existing];
      for (const recipient of batch) {
        let entry: Attempt;
        try {
          const result = await sendCustomEmail({ recipient, subject: subject.trim(), body: body.trim(), image, requestId: id });
          entry = { recipient, result };
        } catch (e) { entry = { recipient, error: e instanceof Error ? e.message : "发送结果未知" }; }
        next = next.map(item => item.recipient.email === recipient.email ? entry : item);
        setAttempts(next);
        if (entry.result?.accepted === false || entry.error) {
          // Do not keep sending into a provider/configuration error. Unattempted
          // recipients remain visible and can be retried with the same key.
          break;
        }
        await new Promise(resolve => setTimeout(resolve, 600));
      }
      await refreshHistory();
    } catch (e) { setError(e instanceof Error ? e.message : "发送准备失败"); }
    finally { setBusy(false); }
  }

  function start() {
    if (!canSend || !window.confirm(`确认向 ${recipients.length} 位收件人逐人发送邮件？`)) return;
    const id = crypto.randomUUID();
    const initial = recipients.map(recipient => ({ recipient }));
    setRequestId(id);
    setAttempts(initial);
    void deliver(recipients, id, initial);
  }

  function reset() {
    if (attempts.some(item => !item.result?.accepted) && !window.confirm("还有邮件未获发送回执，确定清空当前编辑内容？")) return;
    setRequestId(""); setAttempts([]); setSubject(""); setBody(""); setFile(null); setValues(""); setGroupIDs([]); clearPreview();
  }

  const accepted = attempts.filter(item => item.result?.accepted).length;
  const pending = attempts.filter(item => !item.result?.accepted);

  return (
    <section className="glass-panel rounded-2xl">
      <header className="flex items-center justify-between gap-3 border-b border-[var(--admin-border-subtle)] px-6 py-4">
        <h2 className="text-lg font-semibold text-[var(--admin-text)]">自定义邮件</h2>
        {requestId && <button type="button" disabled={busy} onClick={reset} className="admin-button admin-button--secondary">新建邮件</button>}
      </header>
      <div className="space-y-4 px-6 py-5">
        {error && <div role="alert" className="admin-notice admin-notice--error">{error}</div>}
        <fieldset className="space-y-3" disabled={locked}>
          <legend className="text-sm text-[var(--admin-muted)]">收件人</legend>
          <div className="flex flex-wrap gap-2">
            {([["student","学号"],["group","组别"],["email","邮箱"]] as const).map(([key,label]) => (
              <button key={key} type="button" onClick={() => { if (key !== mode) { setMode(key); setValues(""); setGroupIDs([]); clearPreview(); } }} className={`admin-button admin-button--small ${mode === key ? "admin-button--primary" : "admin-button--secondary"}`} aria-pressed={mode === key}>{label}</button>
            ))}
          </div>
          {mode === "group" ? <div className="flex flex-wrap gap-3">
            {groups.map(group => <label key={group.id} className="flex items-center gap-2 text-sm text-[var(--admin-text)]"><input type="checkbox" checked={groupIDs.includes(String(group.id))} onChange={e => { setGroupIDs(current => e.target.checked ? [...current,String(group.id)] : current.filter(id => id !== String(group.id))); clearPreview(); }} />{group.name}</label>)}
          </div> : <textarea aria-label={mode === "student" ? "学号列表" : "邮箱列表"} rows={4} value={values} onChange={e => { setValues(e.target.value); clearPreview(); }} className="admin-field" placeholder={mode === "student" ? "粘贴学号，每行一个" : "粘贴邮箱，每行一个"} />}
          <button type="button" disabled={busy || (mode === "group" ? groupIDs.length === 0 : !values.trim())} onClick={() => void resolve()} className="admin-button admin-button--secondary">{busy && !requestId ? "匹配中…" : "匹配收件人"}</button>
        </fieldset>
        {preview && (
          <div className="space-y-3 rounded-xl border border-[var(--admin-border-subtle)] p-4">
            <h3 className="text-sm font-medium text-[var(--admin-text)]">收件人（{recipients.length}）</h3>
            {preview.issues.map((issue,index) => <label key={index} className="block text-sm text-[var(--admin-muted)]">
              {issue.value}：{issue.message}
              <select className="admin-field mt-1" disabled={locked} value={choices[index] ?? ""} onChange={e => setChoices(current => ({ ...current,[index]:e.target.value }))}>
                <option value="">请选择</option>
                {issue.candidates?.map(candidate => <option key={candidate.userId} value={String(candidate.userId)}>{candidate.name} · {candidate.email}</option>)}
                <option value="skip">跳过</option>
              </select>
            </label>)}
            <div className="max-h-64 overflow-auto text-sm">
              {recipients.map(recipient => <div key={recipient.email} className="flex flex-wrap justify-between gap-2 border-b border-[var(--admin-border-subtle)] py-1.5 text-[var(--admin-text)]"><span>{recipient.name || recipient.email}{recipient.studentId ? ` · ${recipient.studentId}` : ""}</span><span className="text-[var(--admin-muted)]">{recipient.name ? recipient.email : ""}</span></div>)}
            </div>
          </div>
        )}
        <fieldset disabled={locked} className="space-y-4">
          <label className="block text-sm text-[var(--admin-muted)]">主题<input className="admin-field mt-1" value={subject} maxLength={255} onChange={e => setSubject(e.target.value)} /></label>
          <label className="block text-sm text-[var(--admin-muted)]">正文<textarea className="admin-field mt-1 resize-y" rows={8} value={body} maxLength={10000} onChange={e => setBody(e.target.value)} /></label>
          <button type="button" className="admin-button admin-button--secondary admin-button--small" onClick={() => setBody(value => value + "{{name}}")}>插入姓名</button>
          <label className="block text-sm text-[var(--admin-muted)]">添加图片<input key={file ? "selected" : "empty"} type="file" accept="image/png,image/jpeg" className="admin-field mt-1" onChange={e => {
            const selectedFile = e.target.files?.[0];
            if (!selectedFile) return;
            if (!["image/png","image/jpeg"].includes(selectedFile.type) || selectedFile.size > 2*1024*1024) { setFile(null); e.target.value = ""; setError("请选择不超过 2MB 的 PNG 或 JPEG 图片"); return; }
            setFile(selectedFile); setError("");
          }} /></label>
          {file && <div className="flex items-center gap-2 text-sm text-[var(--admin-muted)]">{file.name}<button type="button" className="admin-button admin-button--secondary admin-button--small" onClick={() => setFile(null)}>移除</button></div>}
        </fieldset>
        {(subject || body || imageURL) && <div className="rounded-xl border border-[var(--admin-border-subtle)] p-4">
          <h3 className="text-sm font-medium text-[var(--admin-text)]">邮件预览{recipients[0] ? ` · ${recipients[0].name || recipients[0].email}` : ""}</h3>
          <p className="mt-3 text-sm font-semibold text-[var(--admin-text)]">{personalize(subject, recipients[0])}</p>
          <p className="mt-2 whitespace-pre-wrap break-words text-sm leading-6 text-[var(--admin-text)]">{personalize(body, recipients[0])}</p>
          {imageURL && <img src={imageURL} alt="邮件内嵌图片" className="mt-3 max-h-72 max-w-full object-contain" />}
        </div>}
        {!requestId && <div className="flex justify-end"><button type="button" disabled={!canSend} onClick={start} className="admin-button admin-button--primary">发送{recipients.length ? `（${recipients.length} 人）` : ""}</button></div>}
        {requestId && <div className="space-y-3 rounded-xl border border-[var(--admin-border-subtle)] p-4">
          <h3 className="font-medium text-[var(--admin-text)]">已获回执 {accepted} / {attempts.length}{busy ? " · 发送中" : ""}</h3>
          <div className="max-h-64 overflow-auto space-y-1 text-sm">
            {attempts.map(item => <div key={item.recipient.email} className="flex flex-wrap justify-between gap-2">
              <span>{item.recipient.name || item.recipient.email}</span>
              <span className={item.result?.accepted ? "text-[var(--admin-success)]" : "text-[var(--admin-muted)]"}>{item.result?.accepted ? (item.result.recorded ? "服务商已接受" : "服务商已接受，记录保存失败") : item.result?.error || item.error || "待发送"}</span>
            </div>)}
          </div>
          {!!pending.length && <button type="button" disabled={busy} className="admin-button admin-button--secondary" onClick={() => void deliver(pending.map(item => item.recipient),requestId,attempts)}>继续发送 / 重试（{pending.length}）</button>}
        </div>}
        <div className="border-t border-[var(--admin-border-subtle)] pt-4">
          <button type="button" className="admin-button admin-button--secondary" disabled={busy} onClick={() => void refreshHistory()}>发送记录</button>
          {historyError && <p role="alert" className="text-sm text-[var(--admin-warning)]">{historyError}</p>}
          {history && <div className="mt-3 max-h-96 overflow-auto text-sm">
            {!history.length && <p className="text-[var(--admin-muted)]">暂无发送记录</p>}
            {history.map((item,index) => <div key={index} className="border-b border-[var(--admin-border-subtle)] py-2">
              <div className="flex flex-wrap justify-between gap-2"><span>{item.subject}</span><span>{item.accepted ? "服务商已接受" : item.error || "发送失败"}</span></div>
              <div className="text-xs text-[var(--admin-muted)]">{item.name} {item.email} · {new Date(item.createdAt).toLocaleString("zh-CN")}</div>
            </div>)}
          </div>}
        </div>
      </div>
    </section>
  );
}
