import { useEffect, useRef, useState, type FormEvent } from "react";
import { FileUploadField } from "~/components/file-upload-field";
import { campusClient, campusError, campusPositions, type CampusEvent, type CampusMember, type CampusPosition, type CampusTeam } from "~/lib/campus-competition-client";

type DraftMember = Pick<CampusMember, "name" | "userId"> & { position: CampusPosition | "" };

export function CampusTeamEditor({ event, team, actor, admin, onClose, onSaved }: {
  event: CampusEvent;
  team?: CampusTeam;
  actor: { id: number; name: string };
  admin: boolean;
  onClose: () => void;
  onSaved: (teamId: number) => void;
}) {
  const [name, setName] = useState(team?.name ?? "");
  const [slogan, setSlogan] = useState(team?.slogan ?? "");
  const [badgeUrl, setBadgeUrl] = useState(team?.badgeUrl ?? "");
  const [badgeFiles, setBadgeFiles] = useState<File[]>([]);
  const [captainId, setCaptainId] = useState(team?.captainId ?? actor.id);
  const [members, setMembers] = useState<DraftMember[]>(() => team?.members ? [...team.members] : [{ userId: actor.id, name: actor.name, position: "" }]);
  const [query, setQuery] = useState("");
  const [matches, setMatches] = useState<Pick<CampusMember, "name" | "userId">[]>([]);
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState("");
  const [consent, setConsent] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const submission = useRef<AbortController | null>(null);
  useEffect(() => () => submission.current?.abort(), []);
  useEffect(() => {
    const controller = new AbortController();
    setMatches([]);
    setSearchError("");
    if (!query.trim()) { setSearching(false); return; }
    setSearching(true);
    const timer = window.setTimeout(() => {
      void campusClient.members(event.id, query.trim(), admin, controller.signal).then((rows) => {
        if (!controller.signal.aborted) setMatches(rows);
      }).catch((err) => {
        if (!controller.signal.aborted) setSearchError(campusError(err));
      }).finally(() => {
        if (!controller.signal.aborted) setSearching(false);
      });
    }, 250);
    return () => { window.clearTimeout(timer); controller.abort(); };
  }, [query, event.id, admin]);

  const available = matches.filter((row) => !members.some((m) => m.userId === row.userId));
  const valid = !!name.trim() && members.some((m) => m.userId === captainId) && members.every((m) => m.position) && (admin || consent);

  async function save(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!valid || saving) return;
    setSaving(true);
    setError("");
    const controller = new AbortController();
    submission.current = controller;
    try {
      let url = badgeUrl;
      if (badgeFiles[0]) {
        const uploaded = await campusClient.uploadBadge(event.id, badgeFiles[0], admin, controller.signal);
        url = uploaded.badgeUrl;
        setBadgeUrl(url);
        setBadgeFiles([]);
      }
      if (controller.signal.aborted) return;
      const saved = await campusClient.saveTeam(event.id, team?.id, {
        name: name.trim(), slogan: slogan.trim(), badgeUrl: url, captainId,
        members: members.map(({ userId, position }) => ({ userId, position })),
        consent,
      }, admin, controller.signal);
      if (!controller.signal.aborted) onSaved(saved.id);
    } catch (err) {
      if (!controller.signal.aborted) setError(campusError(err));
    } finally {
      if (!controller.signal.aborted) setSaving(false);
    }
  }

  return <form onSubmit={save} className="admin-design mx-auto max-w-2xl space-y-5 rounded-2xl border border-border-subtle bg-surface-light p-4 sm:p-6">
    <h2 className="text-xl font-semibold">{team ? "管理队伍" : "创建队伍"}</h2>
    <fieldset className="grid gap-4" disabled={saving}>
      <label className="admin-field-label">队伍名称<input className="admin-field" required maxLength={100} value={name} onChange={(e) => setName(e.target.value)} /></label>
      <label className="admin-field-label">队伍口号（选填）<textarea className="admin-field" maxLength={300} rows={2} value={slogan} onChange={(e) => setSlogan(e.target.value)} /></label>
      {badgeUrl && <div className="flex items-center gap-3"><img className="size-16 rounded-lg object-contain" src={badgeUrl} alt="当前队徽" /><button type="button" className="admin-button admin-button--secondary" onClick={() => { setBadgeUrl(""); setBadgeFiles([]); }}>移除队徽</button></div>}
      <FileUploadField label="队徽（选填）" variant="compact" triggerLabel={badgeUrl || badgeFiles.length ? "更换队徽" : "上传队徽"} hint="JPG、PNG 或 WebP，不超过 10 MB" accept="image/jpeg,image/png,image/webp" files={badgeFiles} onFilesChange={setBadgeFiles}
        validateSelection={(files) => files.some((file) => file.size > 10 * 1024 * 1024) ? "图片不能超过 10 MB" : null} />
      <div className="space-y-2">
        <h3 className="font-semibold">参赛成员</h3>
        {members.map((member) => <div key={member.userId} className="grid grid-cols-[minmax(0,1fr)_7rem_auto] items-center gap-2 rounded-lg border border-border-subtle p-2">
          <span className="min-w-0 break-words text-sm">{member.name || "姓名待核实"}{member.userId === captainId && "（队长）"}</span>
          <select required aria-label={`${member.name}的参赛岗位`} className="admin-field min-w-0" value={member.position}
            onChange={(e) => setMembers((old) => old.map((m) => m.userId === member.userId ? { ...m, position: e.target.value as CampusPosition | "" } : m))}>
            <option value="">选择岗位</option>{campusPositions.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
          {member.userId !== captainId ? <button type="button" className="admin-button admin-button--secondary admin-button--small" aria-label={`移除${member.name}`} onClick={() => setMembers((old) => old.filter((m) => m.userId !== member.userId))}>移除</button> : <span className="w-12" />}
        </div>)}
        {admin && <label className="admin-field-label">队长<select className="admin-field" value={captainId} onChange={(e) => setCaptainId(Number(e.target.value))}>
          {members.map((m) => <option key={m.userId} value={m.userId}>{m.name || "姓名待核实"}</option>)}
        </select></label>}
        <label className="admin-field-label">添加成员<input type="search" className="admin-field" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="搜索网站成员姓名" /></label>
        {query.trim() && <div className="max-h-52 space-y-1 overflow-y-auto" aria-live="polite">
          {searchError ? <p role="alert" className="text-sm text-red-600">{searchError}</p> : searching ? <p className="text-sm text-fg-muted">正在搜索…</p> : available.length ? available.map((member) =>
            <button type="button" key={member.userId} className="flex w-full items-center justify-between rounded-lg border border-border-subtle px-3 py-2 text-left text-sm" onClick={() => {
              setMembers((old) => [...old, { ...member, position: "" }]); setQuery("");
            }}><span>{member.name}</span><span>添加</span></button>
          ) : <p className="text-sm text-fg-muted">没有可添加的成员</p>}
        </div>}
      </div>
      {!admin && <label className="flex items-start gap-2 text-sm"><input type="checkbox" required checked={consent} onChange={(e) => setConsent(e.target.checked)} />我已获得所有参赛成员的同意。</label>}
    </fieldset>
    {error && <p className="admin-notice admin-notice--error" role="alert">{error}</p>}
    <div className="flex flex-wrap justify-end gap-2">
      <button type="button" className="admin-button admin-button--secondary" disabled={saving} onClick={onClose}>取消</button>
      <button className="admin-button admin-button--primary" disabled={!valid || saving}>{saving ? "正在保存…" : team ? "保存修改" : "确认报名"}</button>
    </div>
  </form>;
}
