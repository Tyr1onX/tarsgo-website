import type { ArenaStatus } from "~/lib/rmuc-3d-scene";
import "./rmuc-match-hud.css";

type MatchStatus = NonNullable<ArenaStatus["match"]>;
type Team = keyof MatchStatus["sides"];
type Side = MatchStatus["sides"][Team];
type Robot = Side["robots"][number];

export const teamName = (team: Team) => team === "red" ? "红方" : "蓝方";
export const robotNames = { heavy: "重装", infantry: "步兵", sentry: "哨兵" };

function Health({ label, value, max }: { label: string; value: number; max: number }) {
  return <meter className="rmuc-hud-health" aria-label={label} aria-valuetext={`${value} / ${max} HP`} min={0} max={max} value={value}/>;
}

function RobotStatus({ robot, focused }: { robot: Robot; focused: boolean }) {
  const { number, kind, detail, hp, maxHp } = robot;
  const dead = hp <= 0;
  const revival = detail?.revival;
  const flags = dead
    ? ["战亡", ...(revival != null ? [`${revival}%`] : [])]
    : [detail?.weak && "虚弱", detail?.immune && "免疫", detail?.powerOff && "断电", detail?.launcherLocked && "发射锁定"].filter(Boolean);

  return <li className="rmuc-hud-robot" data-robot={robot.id} data-dead={dead} data-focused={focused || undefined}>
    <div className="rmuc-hud-robot-id">
      <strong>{number}</strong>
      <span>{robotNames[kind]}</span>
      {detail && <b aria-label={`${detail.level} 级`}>Lv.{detail.level}</b>}
    </div>
    <Health label={`${number} 号${robotNames[kind]}生命值`} value={hp} max={maxHp}/>
    <div className="rmuc-hud-robot-meta">
      {flags.length > 0 && <span className="rmuc-hud-flags" aria-label={dead && revival != null ? `战亡，复活 ${revival}%` : undefined}>{flags.join(" · ")}</span>}
      <b>{hp}<span>/{maxHp}</span></b>
    </div>
  </li>;
}

function SideStatus({ team, side, focused }: { team: Team; side: Side; focused?: string }) {
  return <section className="rmuc-hud-team" data-team={team} aria-label={teamName(team)}>
    <header className="rmuc-hud-team-header">
      <strong className="rmuc-hud-team-name">{teamName(team)}</strong>
      <div className="rmuc-hud-resource">
        <span>金币</span><b>{side.coins ?? <span aria-label="当前视角不可见">—</span>}</b>
      </div>
      <div className="rmuc-hud-resource">
        <span>科技</span><b>{side.technology ?? <span aria-label="当前视角不可见">—</span>}</b>
      </div>
      <div className="rmuc-hud-resource rmuc-hud-structure">
        <span>前哨站{side.outpost > 0 && side.outpostOwner !== team && <small> · {teamName(side.outpostOwner)}</small>}</span>
        <b>{side.outpost}</b>
        <Health label={teamName(team) + "侧前哨站生命值"} value={side.outpost} max={side.outpostMaxHp}/>
      </div>
      <div className="rmuc-hud-resource rmuc-hud-structure rmuc-hud-base">
        <span>基地</span><b>{side.base}</b>
        <Health label={teamName(team) + "基地生命值"} value={side.base} max={side.baseMaxHp}/>
      </div>
    </header>
    <ul className="rmuc-hud-roster">
      {side.robots.map(robot => <RobotStatus key={robot.id} robot={robot} focused={robot.id === focused}/>)}
    </ul>
  </section>;
}

export function ArenaMatchHud({ status }: { status: ArenaStatus }) {
  const match = status.match;
  if (!match) return null;
  const seconds = Math.max(0, match.seconds);
  const time = `${String(Math.floor(seconds / 60)).padStart(2, "0")}:${String(seconds % 60).padStart(2, "0")}`;
  const phase = match.phase === "finished" ? "finished" : status.paused ? "paused" : status.countdown ? "countdown" : match.phase;
  const phaseLabel = { ready: "准备阶段", countdown: "开赛倒计时", running: "比赛进行中", paused: "已暂停", finished: "比赛结束" }[phase];
  const winner = match.winner === "draw" ? "平局" : match.winner && `${teamName(match.winner)}胜利`;

  return <section className="rmuc-match-hud" data-phase={phase} aria-label="比赛信息">
    <SideStatus team="red" side={match.sides.red} focused={status.focus?.id}/>
    <div className="rmuc-hud-clock" data-winner={match.winner ?? undefined}>
      <strong aria-label={status.countdown ? "开赛倒计时秒数" : "比赛剩余时间"}>{status.countdown ?? time}</strong>
      <div role="status"><span>{phaseLabel}</span>{phase === "finished" && winner && <b>{winner}</b>}</div>
    </div>
    <SideStatus team="blue" side={match.sides.blue} focused={status.focus?.id}/>
  </section>;
}
