import { useEffect, useState, type FormEvent } from "react";
import { Link } from "react-router";
import { BrandLoader } from "~/components/brand-loader";
import { CampusTeamEditor } from "~/components/campus-team-editor";
import { getAuthUserName } from "~/lib/auth-client";
import { campusAPI, campusClient, campusError, campusPositions, type CampusEvent, type CampusTeam, type CampusTeams } from "~/lib/campus-competition-client";
import { usePublicIdentity } from "~/lib/public-identity";

const button = "admin-button admin-button--secondary";
const primary = "admin-button admin-button--primary";
const panel = "rounded-xl border border-border-subtle bg-surface-light p-4 sm:p-5";

type View = { kind: "list" } | { kind: "event"; create: boolean } | { kind: "detail"; teamId: number } | { kind: "team"; teamId?: number };

function TeamBadge({ team, large = false }: { team: CampusTeam; large?: boolean }) {
  const size = large ? "size-24" : "size-16";
  return team.badgeUrl
    ? <img src={team.badgeUrl} alt={`${team.name}队徽`} className={`${size} shrink-0 rounded-xl bg-surface-primary object-contain`} loading="lazy" />
    : <span aria-hidden="true" className={`${size} flex shrink-0 items-center justify-center rounded-xl bg-surface-dark text-xl font-semibold text-fg-muted`}>{Array.from(team.name)[0] || "队"}</span>;
}

function PositionCounts({ team }: { team: CampusTeam }) {
  return <dl className="grid grid-cols-4 gap-2 border-t border-border-subtle pt-3 text-center text-sm">
    {campusPositions.map(([value, label]) => <div key={value}><dt className="text-xs text-fg-muted">{label}</dt><dd className="mt-1 font-semibold tabular-nums">{team.counts[value] ?? 0}</dd></div>)}
  </dl>;
}

function TeamCard({ team, onOpen }: { team: CampusTeam; onOpen: () => void }) {
  return <button type="button" onClick={onOpen} className={`${panel} flex min-w-0 flex-col gap-4 text-left hover:border-[var(--theme-border-strong)] focus-visible:outline-2 focus-visible:outline-offset-2`}>
    <div className="flex min-w-0 items-start gap-3">
      <TeamBadge team={team} />
      <div className="min-w-0 flex-1"><h3 className="break-words text-lg font-semibold">{team.name}</h3>
        {team.slogan && <p className="mt-1 line-clamp-2 break-words text-sm text-fg-muted">{team.slogan}</p>}
        <p className="mt-1 text-sm text-fg-muted">{team.total} 人</p>
      </div>
    </div>
    <div className="mt-auto w-full"><PositionCounts team={team} /></div>
  </button>;
}

function TeamDetail({ team, onBack, onEdit, onCancel }: { team: CampusTeam; onBack: () => void; onEdit?: () => void; onCancel?: () => Promise<void> }) {
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  async function cancel() {
    if (busy || !onCancel || !window.confirm(`确定取消「${team.name}」的报名？成员将可以重新报名。`)) return;
    setBusy(true);
    setError("");
    try { await onCancel(); } catch (err) { setError(campusError(err)); setBusy(false); }
  }
  return <section className="space-y-5">
    <button className={button} onClick={onBack} disabled={busy}>返回队伍列表</button>
    <div className={`${panel} space-y-5`}>
      <div className="flex flex-wrap items-start gap-4">
        <TeamBadge team={team} large />
        <div className="min-w-0 flex-1"><h2 className="break-words text-2xl font-semibold">{team.name}</h2>
          {team.slogan && <p className="mt-2 break-words text-fg-muted">{team.slogan}</p>}
          <p className="mt-2 text-sm text-fg-muted">{team.total} 人</p>
        </div>
        {(onEdit || onCancel) && <div className="flex flex-wrap gap-2">
          {onEdit && <button className={primary} onClick={onEdit} disabled={busy}>编辑队伍</button>}
          {onCancel && <button className={button} onClick={() => void cancel()} disabled={busy}>取消报名</button>}
        </div>}
      </div>
      <PositionCounts team={team} />
      {team.members ? <div className="grid gap-4 sm:grid-cols-2">
        {campusPositions.map(([value, label]) => {
          const members = team.members!.filter((m) => m.position === value);
          return members.length > 0 ? <section key={value} className="space-y-2">
            <h3 className="font-semibold">{label}</h3>
            <ul className="space-y-1">{members.map((m) => <li key={m.userId} className="text-sm">{m.name || "姓名待核实"}{m.userId === team.captainId && <span className="ml-2 text-fg-muted">队长</span>}</li>)}</ul>
          </section> : null;
        })}
      </div> : <p className="text-sm text-fg-muted">成员名单未公开</p>}
      {error && <p role="alert" className="admin-notice admin-notice--error">{error}</p>}
    </div>
  </section>;
}

function EventEditor({ event, onClose, onSaved }: { event?: CampusEvent; onClose: () => void; onSaved: (id: number) => void }) {
  const [name, setName] = useState(event?.name ?? "");
  const [season, setSeason] = useState(event?.season ?? "");
  const [registrationOpen, setRegistrationOpen] = useState(event?.registrationOpen ?? false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function save(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      const saved = await campusClient.saveEvent(event?.id, { name: name.trim(), season: season.trim(), registrationOpen });
      onSaved(saved.id);
    } catch (err) { setError(campusError(err)); setBusy(false); }
  }
  return <form onSubmit={save} className={`${panel} mx-auto max-w-xl space-y-4`}>
    <h2 className="text-lg font-semibold">{event ? "赛事设置" : "创建赛事"}</h2>
    <fieldset disabled={busy} className="grid gap-3">
      <label className="admin-field-label">赛事名称<input className="admin-field" required maxLength={200} value={name} onChange={(e) => setName(e.target.value)} /></label>
      <label className="admin-field-label">所属赛季<input className="admin-field" required maxLength={80} value={season} onChange={(e) => setSeason(e.target.value)} /></label>
      <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={registrationOpen} onChange={(e) => setRegistrationOpen(e.target.checked)} />开放报名</label>
    </fieldset>
    {error && <p role="alert" className="admin-notice admin-notice--error">{error}</p>}
    <div className="flex justify-end gap-2"><button type="button" className={button} disabled={busy} onClick={onClose}>取消</button>
      <button className={primary} disabled={busy || !name.trim() || !season.trim()}>{busy ? "正在保存…" : "保存赛事"}</button></div>
  </form>;
}

export function CampusCompetitionWorkspace({ admin = false }: { admin?: boolean }) {
  const { user, authError } = usePublicIdentity();
  const actor = user?.id ?? 0;
  // Remount the workspace on account switches so no previous roster or editor survives.
  if (user === undefined && !authError) return <BrandLoader label="正在加载校内赛" />;
  if (admin && (!user || !["admin", "super_admin"].includes(user.role.name))) return <p role="alert">当前账号无管理权限</p>;
  return <CampusCompetitionContent key={`${admin}:${actor}`} admin={admin} actor={actor} actorName={user ? getAuthUserName(user) : ""} />;
}

function CampusCompetitionContent({ admin, actor, actorName }: { admin: boolean; actor: number; actorName: string }) {
  const [events, setEvents] = useState<CampusEvent[] | null>(null);
  const [selectedId, setSelectedId] = useState<number>();
  const [data, setData] = useState<{ eventId: number; value: CampusTeams } | null>(null);
  const [view, setView] = useState<View>({ kind: "list" });
  const [query, setQuery] = useState("");
  const [revision, setRevision] = useState(0);
  const [eventsError, setEventsError] = useState("");
  const [teamsError, setTeamsError] = useState("");
  const event = events?.find((e) => e.id === selectedId) ?? events?.find((e) => e.registrationOpen) ?? events?.[0];
  const eventId = event?.id;
  const snapshot = data && data.eventId === eventId && (data.value.viewerId ?? 0) === actor ? data.value : null;
  const reload = () => { setData(null); setRevision((value) => value + 1); };
  const back = () => setView({ kind: "list" });

  useEffect(() => {
    const controller = new AbortController();
    setEventsError("");
    void campusClient.events(admin, controller.signal).then((rows) => {
      if (!controller.signal.aborted) setEvents(rows);
    }).catch((err) => { if (!controller.signal.aborted) setEventsError(campusError(err)); });
    return () => controller.abort();
  }, [admin, revision]);

  useEffect(() => {
    const controller = new AbortController();
    setData(null);
    setTeamsError("");
    if (eventId) {
      void campusClient.teams(eventId, admin, controller.signal).then((value) => {
        if (!controller.signal.aborted) {
          if ((value.viewerId ?? 0) !== actor) { setTeamsError("登录状态已变化，请刷新页面"); return; }
          setData({ eventId, value });
        }
      }).catch((err) => { if (!controller.signal.aborted) setTeamsError(campusError(err)); });
    }
    return () => controller.abort();
  }, [eventId, admin, actor, revision]);

  const team = view.kind === "detail" || view.kind === "team" ? snapshot?.teams.find((t) => t.id === view.teamId) : undefined;
  const myTeam = snapshot?.teams.find((t) => t.id === snapshot.myTeamId);
  const search = query.trim().toLowerCase();
  const teams = snapshot?.teams.filter((t) => !search || t.name.toLowerCase().includes(search) || (admin && t.members?.some((m) => m.name.toLowerCase().includes(search)))) ?? [];
  const editable = (t: CampusTeam) => admin || Boolean(event?.registrationOpen && snapshot?.isCaptain && snapshot.myTeamId === t.id);

  return <div className="admin-design space-y-6">
    <header className="flex flex-wrap items-center justify-between gap-3">
      <h1 className="text-3xl font-semibold tracking-tight">{admin ? "校内赛管理" : "校内赛"}</h1>
      {admin && view.kind === "list" && <button className={primary} onClick={() => setView({ kind: "event", create: true })}>创建赛事</button>}
    </header>
    {view.kind === "event" && admin ? <EventEditor event={view.create ? undefined : event} onClose={back} onSaved={(id) => { setSelectedId(id); back(); reload(); }} />
    : eventsError ? <div className="space-y-2"><p role="alert">{eventsError}</p><button className={button} onClick={reload}>重试</button></div>
    : !events ? <BrandLoader label="正在加载赛事" />
    : !event ? <p className="text-fg-muted">暂无赛事</p>
    : <>
      <section className="flex flex-wrap items-center justify-between gap-3 border-b border-border-subtle pb-4">
        <div className="min-w-0"><h2 className="break-words text-xl font-semibold">{event.name}</h2>
          <div className="mt-1 flex flex-wrap items-center gap-3 text-sm text-fg-muted"><span>{event.season}</span>
            <span className={event.registrationOpen ? "admin-status admin-status--account-enabled" : "admin-status"}>{event.registrationOpen ? "报名开放" : "报名关闭"}</span>
          </div>
        </div>
        {events.length > 1 && <label className="admin-field-label">切换赛事<select className="admin-field" value={event.id} onChange={(e) => { setSelectedId(Number(e.target.value)); setQuery(""); back(); }}>
          {events.map((e) => <option key={e.id} value={e.id}>{e.season} · {e.name}</option>)}
        </select></label>}
      </section>
      {view.kind === "team" && snapshot && actor && (!view.teamId ? event.registrationOpen && !snapshot.myTeamId && !admin : team && editable(team)) ?
        <CampusTeamEditor key={`${event.id}:${view.teamId ?? "new"}`} event={event} team={team} actor={{ id: actor, name: actorName }} admin={admin} onClose={back}
          onSaved={(id) => { setView({ kind: "detail", teamId: id }); reload(); }} />
      : teamsError ? <div className="space-y-2"><p role="alert">{teamsError}</p><button className={button} onClick={reload}>重试</button></div>
      : !snapshot ? <BrandLoader label="正在加载参赛队伍" />
      : view.kind === "detail" && team ? <TeamDetail team={team} onBack={back}
        onEdit={editable(team) ? () => setView({ kind: "team", teamId: team.id }) : undefined}
        onCancel={admin ? async () => { await campusClient.cancelTeam(event.id, team.id); back(); reload(); } : undefined} />
      : <>
        <div className="flex flex-wrap items-end justify-between gap-3">
          <label className="admin-field-label min-w-0 flex-1 sm:max-w-xs">{admin ? "搜索队伍或成员" : "搜索队伍"}<input className="admin-field" type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder={admin ? "队伍或成员姓名" : "队伍名称"} /></label>
          <div className="flex flex-wrap gap-2">
            {admin ? <>
              <button className={button} onClick={() => setView({ kind: "event", create: false })}>赛事设置</button>
              <a className={button} href={`${campusAPI(true)}/${event.id}/export`}>导出名单</a>
            </> : myTeam ? <button className={primary} onClick={() => setView({ kind: "detail", teamId: myTeam.id })}>{editable(myTeam) ? "管理队伍" : "我的队伍"}</button>
            : event.registrationOpen && (actor ? <button className={primary} onClick={() => setView({ kind: "team" })}>创建队伍</button>
              : <Link className={primary} to="/login?redirect=%2Fcampus-competition">登录报名</Link>)}
          </div>
        </div>
        {teams.length ? <section aria-label="参赛队伍" className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {teams.map((t) => <TeamCard key={t.id} team={t} onOpen={() => setView({ kind: "detail", teamId: t.id })} />)}
        </section> : <p className="py-8 text-center text-sm text-fg-muted">{search ? "未找到匹配的队伍" : "暂无参赛队伍"}</p>}
      </>}
    </>}
  </div>;
}
