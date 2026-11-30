import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent, type RefObject } from "react";
import {getOptionalCurrentUser,subscribeAuthStateChange} from "~/lib/auth-client";
import {apiRequest} from "~/lib/api-client";
import {joystickVector} from "~/lib/rmuc-3d-input";
import { useLocation, useNavigate } from "react-router";
import { getExperienceReturnTo, getPixelReturn } from "~/lib/experience-navigation";
import type { Route } from "./+types/pixel-jijia-arena";
import { buildPublicMeta } from "~/lib/social-meta";
import type { ArenaController, ArenaLoadProgress, ArenaStatus } from "~/lib/rmuc-3d-scene";
import {DEFAULT_ARENA_SETTINGS,loadArenaSettings,saveArenaSettings,type ArenaSettings} from "~/lib/rmuc-3d-settings";
import {defaultStrategy,STRATEGY_PRESETS,WEIGHT_KEYS,type Strategy} from "~/lib/rmuc-3d-strategy";
import {pairedSummary,type ExperimentProgress} from "~/lib/rmuc-3d-experiment";
import {TEXTBOOK_CHAPTERS,TEXTBOOK_POINTS,TEXTBOOK_RULES,TEXTBOOK_FIGURES,RULEBOOK_VERSION,rulePage,faqUrl,isIntroTopic,isBasicTopic,isResourceTopic,type TextbookRule,type TextbookTopic} from "~/lib/rmuc-textbook";
import "./pixel-jijia-arena.css";

export function meta({}: Route.MetaArgs) {
  return buildPublicMeta({
    title: "RMUC 2027 三维战场 | TARSGO",
    description: "RMUC 2027 官方 CAD 场地，支持自由探索与机器人对抗训练。",
    path: "/pixel-jijia/arena",
    image: "/assets/images/Social/home.jpg",
  });
}

function ControlIcon({kind}:{kind:"up"|"down"|"boost"|"fire"|"interact"}){
  return <svg viewBox="0 0 32 32" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    {kind==="fire"?<><circle cx="16" cy="16" r="9"/><path d="M16 3v7m0 12v7M3 16h7m12 0h7"/><circle cx="16" cy="16" r="1.5" fill="currentColor"/></>:kind==="interact"?<><path d="M15 5H6v22h9M17 9l7 7-7 7M10 16h14"/></>:kind==="boost"?<><path d="m8 17 8-8 8 8M8 24l8-8 8 8"/><path d="M16 4v2"/></>:<path d={kind==="up"?"m7 17 9-9 9 9M16 8v16":"m7 15 9 9 9-9M16 8v16"}/>}
  </svg>;
}
const weightLabels={attack:"进攻",defense:"防御",resources:"资源",technology:"科技",cooperation:"协同"};
function StrategyEditor({label,value,onChange,disabled}:{label:string;value:Strategy;onChange:(s:Strategy)=>void;disabled:boolean}){
  return <fieldset disabled={disabled} className="rmul3d-strategy">
    <legend>{label}</legend>
    <label>算法<select aria-label={label+"算法"} value={value.algorithm} onChange={e=>onChange({...value,algorithm:e.target.value as Strategy["algorithm"]})}><option value="priority">规则优先级</option><option value="utility">任务效用评分</option></select></label>
    {value.algorithm==="utility"&&<>
      <div className="rmul3d-presets">{Object.entries({balanced:"均衡",attack:"进攻",defense:"防御",technology:"科技"}).map(([key,name])=><button key={key} type="button" onClick={()=>onChange({...value,weights:{...STRATEGY_PRESETS[key]}})}>{name}</button>)}</div>
      {WEIGHT_KEYS.map(k=><label key={k}>{weightLabels[k]}<input aria-label={label+weightLabels[k]} type="range" min="0" max="100" step="1" value={value.weights[k]} onChange={e=>onChange({...value,weights:{...value.weights,[k]:Number(e.target.value)}})}/><output>{value.weights[k]}</output></label>)}
    </>}
  </fieldset>;
}
function ExperimentResults({progress,onExport}:{progress:ExperimentProgress;onExport:()=>void}){
  const summary=pairedSummary(progress.results);
  function download(){
    const url=URL.createObjectURL(new Blob([JSON.stringify({schema:1,ruleVersion:"RMUC 2027 V1.0.0",codeVersion:import.meta.env.VITE_ARENA_CODE_VERSION??"unknown",...summary,rounds:progress.results},null,2)],{type:"application/json"}));
    const a=document.createElement("a");a.href=url;a.download="rmuc-experiment.json";a.click();onExport();setTimeout(()=>URL.revokeObjectURL(url),1000);
  }
  return <div className="rmul3d-experiment-results">
    <p>已完成 {progress.completed}/{progress.total} 场 · 完整配对 {summary.completePairs}</p>
    {progress.results.length>0&&<><p>A 胜 {summary.aWins} · B 胜 {summary.bWins} · 平 {summary.draws}　红胜 {summary.redWins} · 蓝胜 {summary.blueWins}</p>
    <div className="rmul3d-experiment-table"><table><thead><tr><th>种子</th><th>红 / 蓝</th><th>胜方</th><th>控制度 红 / 蓝</th><th>伤害 红 / 蓝</th></tr></thead><tbody>{progress.results.map(r=><tr key={r.index}><td>{r.seed}</td><td>{r.swapped?"B / A":"A / B"}</td><td>{r.winner==="red"?"红":r.winner==="blue"?"蓝":"平"}</td><td>{r.sides.red.control} / {r.sides.blue.control}</td><td>{r.sides.red.damage} / {r.sides.blue.damage}</td></tr>)}</tbody></table></div><button onClick={download}>导出 JSON</button></>}
  </div>;
}

const teamName=(team:"red"|"blue")=>team==="red"?"红方":"蓝方";
const robotNames={heavy:"重装",infantry:"步兵",sentry:"哨兵"};
function ArenaScore({status}:{status:ArenaStatus}){
  const m=status.match;if(!m)return null;
  const clock=String(Math.floor(Math.max(0,m.seconds)/60)).padStart(2,"0")+":"+String(Math.max(0,m.seconds)%60).padStart(2,"0");
  function side(team:"red"|"blue"){
    const value=m!.sides[team];
    return <div className={"rmuc-score-side "+team}><strong>{teamName(team)}</strong>
      <span>基地生命值 <b>{value.base}</b></span>
      <span title={teamName(team)+"侧前哨站；"+(value.outpost>0?teamName(value.outpostOwner)+"拥有":"已击毁")}>前哨站生命值 <b>{value.outpost}</b>{value.outpost>0&&value.outpostOwner!==team&&<small>{teamName(value.outpostOwner)}拥有</small>}</span>
      <span>金币 <b title={value.coins===null?"当前视角不可见":undefined}>{value.coins??"—"}</b></span>
    </div>;
  }
  return <section className="rmuc-score" aria-label="比赛信息">{side("red")}<div className="rmuc-score-time"><small>{status.countdown?"比赛倒计时":m.phase==="finished"?"比赛结束":"比赛剩余时间"}</small><strong>{status.countdown??clock}</strong>{status.paused&&m.phase!=="finished"&&<small>已暂停</small>}{m.phase==="finished"&&<b>{m.winner==="draw"?"平局":m.winner?teamName(m.winner)+"胜利":""}</b>}</div>{side("blue")}</section>;
}
function RobotTelemetry({status}:{status:ArenaStatus}){
  const m=status.match,f=status.focus;if(!m||!f)return null;
  return <section className={"rmuc-telemetry "+f.team} aria-label="当前机器人状态">
    <strong>{teamName(f.team)} {f.number}号 {robotNames[f.kind]} · {f.manual?"人工接管":"观察"}</strong>
    <div><span>生命值 <b>{m.hp}/{m.maxHp}</b></span><span>弹药 <b>{m.ammo}{m.reserve>0?" + "+m.reserve:""}</b></span>{m.heatLimit>0&&<span>热量 <b>{m.heat}/{m.heatLimit}</b></span>}{m.power&&<span>缓冲能量 <b>{m.power.buffer}/60 J</b></span>}</div>
    {m.revival?.dead?<span>战亡 · 复活 {Math.floor(m.revival.progress*100)}%</span>:<>{!!m.power?.locked&&<span>底盘断电 {m.power.locked}s</span>}{m.thermalLock&&<span>发射锁定</span>}{m.revival?.weak&&<span>虚弱</span>}{m.revival?.immune&&<span>免疫</span>}{m.pendingAmmo>0&&<span>补弹 {m.pendingAmmo}s</span>}{m.pendingHeal>0&&<span>回血 {m.pendingHeal}s</span>}</>}
  </section>;
}
function TextbookNavigation({topic,onSelect}:{topic:TextbookTopic;onSelect:(id:TextbookTopic)=>void}){
  const point=TEXTBOOK_POINTS.find(p=>p.id===topic)!;
  return <nav className="rmuc-textbook-nav" aria-label="教材目录">
    {TEXTBOOK_CHAPTERS.map((chapter,i)=>chapter.sections&&<section key={chapter.title}>
      {point.chapter===i+1?<h2>第 {i+1} 章 · {chapter.title}</h2>:<button className="rmuc-textbook-chapter" onClick={()=>onSelect(chapter.sections![0].points[0].id)}>第 {i+1} 章 · {chapter.title}</button>}
      {point.chapter===i+1&&chapter.sections.map((section,j)=><section key={section.title}><h3>{i+1}.{j+1} {section.title}</h3>
        {section.points.map((item,k)=><button key={item.id} data-topic={item.id} aria-current={item.id===topic?"page":undefined} onClick={()=>onSelect(item.id)}><span>{i+1}.{j+1}.{k+1}</span>{item.title}</button>)}
      </section>)}
    </section>)}
  </nav>;
}
function TextbookArticle({status}:{status:ArenaStatus}){
  const t=status.teaching!,point=TEXTBOOK_POINTS.find(p=>p.id===t.topic)!;
  const area=status.match?.sides.blue.outpostArea;
  const activeRules:TextbookRule[]=[];
  if(isIntroTopic(t.topic)){
    if(t.topic==="intro-lineup"&&status.focus)activeRules.push("lineup");
    if(t.topic==="intro-field")activeRules.push(status.view==="top"||status.view==="all"?"symmetry":"battlefield");
    if(t.topic==="intro-flow"){if(status.countdown)activeRules.push("countdown");else if(status.match?.phase==="running")activeRules.push("duration");}
    if(t.topic==="intro-outcome"&&status.match?.phase==="finished")activeRules.push("victoryControl");
  }else if(isResourceTopic(t.topic)){
    const r=t.resources,m=status.match;
    if(r&&m){if(r.received)activeRules.push("damageRule");if(r.supply)activeRules.push("supplyHeal","logisticsRule");if(m.revival?.dead)activeRules.push("deathReset","reviveRate");if(m.thermalLock)activeRules.push("heatLock");if(m.power?.locked)activeRules.push("powerRule");if(r.credited)activeRules.push("ammoLocal","ammoRemote");if(r.shotDamage)activeRules.push("xpDamage","shotCost");}
  }else if(isBasicTopic(t.topic)){
    if(t.topic==="basic-take"&&status.focus?.kind==="sentry")activeRules.push("sentryControl");
    if(t.basic?.hit)activeRules.push("shotCost");
  }else if(area){
    const red=area.activated.red,blue=area.activated.blue;
    switch(t.topic){
      case "field":activeRules.push(red||blue?"composition":"initial");if(red)activeRules.push("central");if(blue)activeRules.push("outpost");break;
      case "activation":if(t.contact&&red)activeRules.push("central");else if(!t.contact&&red)activeRules.push("expiry");break;
      case "benefit":if(t.centralDefense)activeRules.push("defense");if(blue&&area.full&&area.controller==="blue")activeRules.push("healing");break;
      case "capture":if(area.controller==="red"&&!area.full)activeRules.push("protection");else if(red&&area.progressing)activeRules.push("capture");break;
      case "contest":if(area.contested)activeRules.push("contest");if(!t.contact&&red)activeRules.push("expiry");if(!area.contested&&area.progress>0)activeRules.push(area.progressing?"capture":"rollback");break;
      case "recovery":if(!t.contact&&red)activeRules.push("expiry");if(!area.full&&!area.activated[area.controller]||t.finished&&area.full)activeRules.push("recovery");break;
      case "building":{const side=status.match!.sides.blue;if(side.outpost===0)activeRules.push("destroy","rotation");else if(side.outpostOwner==="red"&&area.full)activeRules.push("rebuild","rotation");else if(side.outpost===1000)activeRules.push("hp");break;}
      case "practice":if(area.contested)activeRules.push("contest");else if(area.progress>0&&!area.progressing)activeRules.push("rollback");else if(red&&(area.full||area.controller==="red"))activeRules.push("capture");else if(t.captured&&!red)activeRules.push("recovery");if(!t.contact&&red)activeRules.push("expiry");break;
    }
  }
  const sections=[["规则解读",point.definition],["触发条件",point.condition],["实际效果",point.effect],["容易误解的地方",point.misconception],["观察重点",point.observe],["操作方法",point.operation]];
  return <article className="rmuc-textbook-article">
    {point.rules.length>0&&<section className="rmuc-rule-source">
      <h2>官方规则原文</h2><small>{RULEBOOK_VERSION}</small>
      {point.rules.map(id=>{const rule=TEXTBOOK_RULES[id];return <blockquote key={id} data-rule={id} data-active={activeRules.includes(id)}><a href={rulePage(rule.page)} target="_blank" rel="noreferrer">{rule.clause} · 第 {rule.page} 页</a><p>{rule.text}</p></blockquote>;})}
      {point.figures.map(id=>{const fig=TEXTBOOK_FIGURES[id];return <details key={id}><summary>{fig.name}</summary><a href={rulePage(fig.page)} target="_blank" rel="noreferrer"><img src={"/assets/images/arena/rmuc-rule-"+id+".png"} alt={fig.name+"（官方原图）"} loading="lazy"/></a></details>;})}
      {point.faq.length>0&&<p className="rmuc-rule-faq">官方答疑 {point.faq.map(id=><a key={id} href={faqUrl(id)} target="_blank" rel="noreferrer">#{id}</a>)}</p>}
    </section>}
    {isBasicTopic(t.topic)&&<section className="rmuc-rule-source"><h2>模拟器操作说明</h2><p>以下按当前模拟器的控制接口讲解，非官方选手端按键规范。</p></section>}
    {sections.map(([heading,content])=><section key={heading}><h2>{heading}</h2><p>{content}</p></section>)}
  </article>;
}
function TextbookDemo({status,onCommand}:{status:ArenaStatus;onCommand:(id:string)=>void}){
  const t=status.teaching!,side=status.match?.sides.blue,area=side?.outpostArea;
  const point=TEXTBOOK_POINTS.find(p=>p.id===t.topic)!;
  const basic=t.basic;
  const action=t.topic==="practice"&&!status.robot?"take":t.paused?"resume":"pause";
  const label=t.topic==="practice"&&!status.robot?"接管练习":t.paused?t.step===-1||t.finished?"播放":"继续":"暂停";
  if(t.resources&&status.match){
    const r=t.resources,m=status.match,topic=t.topic,manual=basic?.manual;
    const cells:[string,string|number][]=[];
    const add=(name:string,value:string|number)=>cells.push([name,value]);
    if(["resource-health","resource-supply","resource-revive","resource-practice"].includes(topic)){add("红方生命值",m.hp+" / "+m.maxHp+" HP");add("累计实际受伤",r.received+" HP");}
    if(["resource-supply","resource-ammo","resource-practice","resource-revive"].includes(topic)){add("补给区",r.supply?"有效激活":r.contact?"已进入":"区外");add("实际补给回血",r.healed+" HP");add("后勤系数",r.logistics.toFixed(2));}
    if(topic==="resource-health"){add("状态",m.hp>0?"存活":"战亡");if(r.received>0)add("本演示伤害来源","弹道命中");}
    if(topic==="resource-revive"){add("复活读条",Math.round((m.revival?.progress??0)*100)+"%");add("当前状态",m.revival?.dead?"战亡":m.revival?.weak&&m.revival?.immune?"虚弱 / 无敌":m.revival?.weak?"虚弱":m.revival?.immune?"无敌":"正常");add("付费复活",m.revival?.cost??0);add("底盘功率上限",(m.power?.limit??0)+" W");add("队伍金币",m.coins);}
    if(["resource-coins","resource-ammo","resource-practice"].includes(topic)){add("红方 / 蓝方金币",(m.sides.red.coins??"—")+" / "+(m.sides.blue.coins??"—"));add("允许发弹量",m.ammo);add("累计兑换到账",r.credited);add("兑换方案",m.ammoCost+" 金币 / "+m.ammoCount+" 发");add("等待到账",m.pendingAmmo>0?m.pendingAmmo.toFixed(1)+" 秒":"—");}
    if(["resource-heat","resource-practice"].includes(topic)){add("枪口热量",m.heat.toFixed(1)+" / "+m.heatLimit);add("发射状态",m.thermalLock==="permanent"?"永久锁定":m.thermalLock?"冷却锁定":m.canFire?"可发射":"暂不可发射");add("基础冷却速率",r.cooling+" / 秒");}
    if(["resource-power","resource-practice","resource-xp"].includes(topic)){add("估算需求 / 上限",(status.focus?.demand??0).toFixed(1)+" / "+(m.power?.limit??0)+" W");add("缓冲能量",(m.power?.buffer??0).toFixed(1)+" J");add("底盘状态",m.power?.locked? "断电 "+m.power.locked.toFixed(1)+" 秒":"供电");}
    if(topic==="resource-xp"){add("经验",m.xp??0);add("等级 / 上限",m.level+" / "+r.cap);add("生命值上限",m.maxHp+" HP");add("热量上限 / 冷却",m.heatLimit+" / "+r.cooling);}
    if(topic==="resource-performance"){add("队伍科技等级",m.sides.red.technology??0);add("等级上限",r.cap);add("当前配置",m.performance? (m.performance.chassis==="hp"?"血量":"功率")+"优先 / "+(m.performance.launcher==="cooling"?"冷却":"爆发")+"优先":"—");}
    const h=r.history,first=h[0]?.at??0,last=h.at(-1)?.at??first,span=Math.max(1,last-first),peak=Math.max(1,...h.map(p=>Math.max(p.heat,p.limit)))*1.12;
    const path=(key:"heat"|"limit")=>h.map((p,i)=>(i?"L":"M")+(34+(p.at-first)/span*280).toFixed(1)+" "+(106-p[key]/peak*88).toFixed(1)).join(" ");
    return <section className="rmuc-textbook-demo-controls" aria-label="实时演示控制">
      <div className="rmuc-textbook-playback rmuc-basic-controls">{(status.panel?[]:status.controls??[]).map(c=><button key={c.id} data-world-command={c.id} disabled={c.disabled} onClick={()=>onCommand(c.id)}>{c.id==="resume"?(t.step===-1?"播放":"继续"):c.label}</button>)}</div>
      <div className="rmuc-textbook-metrics">{cells.map(([name,value])=><div key={name}><span>{name}</span><strong>{value}</strong></div>)}</div>
      {topic==="resource-heat"&&<figure className="rmuc-resource-history"><figcaption>实际枪口热量 · 金色实线 / 上限虚线</figcaption><svg viewBox="0 0 328 132" role="img" aria-label="裁判实际热量随时间变化"><path d="M34 12V106H314" fill="none" stroke="currentColor" opacity=".4"/><text x="3" y="17">{Math.round(peak)}</text><text x="15" y="108">0</text><text x="34" y="125">0s</text><text x="314" y="125" textAnchor="end">{span.toFixed(1)}s</text><path d={path("limit")} fill="none" stroke="#aebbbd" strokeDasharray="4 4"/><path d={path("heat")} fill="none" stroke="#efca7a" strokeWidth="2"/></svg></figure>}
      {topic==="resource-performance"&&r.profiles&&<table className="rmuc-resource-profiles"><thead><tr><th>步兵</th><th>HP</th><th>W</th><th>热量</th><th>冷却/s</th></tr></thead><tbody>{r.profiles.map(p=><tr key={p.id}><th>{p.id.endsWith("03")?"03":"04"}</th><td>{p.hp}</td><td>{p.power}</td><td>{p.heat}</td><td>{p.cooling}</td></tr>)}</tbody></table>}
      {topic==="resource-practice"&&<p className="rmuc-teaching-legend">有效攻击 {r.shotDamage} HP · 补给回血 {r.healed} HP · 兑换到账 {r.credited} 发</p>}
      <p role="status" className="rmuc-textbook-practice">{t.error??(t.done?"练习完成：已恢复继续战斗的能力":t.finished?"演示结束":t.paused?"已暂停":manual?"亲自操作":"演示中")}</p>
    </section>;
  }
  if(basic){
    const views:Record<ArenaStatus["view"],string>={first:status.robot?"人工接管":"地面观察",third:"飞行",all:"全局",red:"红方",blue:"蓝方",top:"俯视",follow:"跟随","ai-first":"机器人视角",detail:"局部"};
    const labels:Record<string,string>={resume:t.step===-1?"播放":"继续",pause:"暂停",replay:"重播",returnControl:"回到场外"};
    const practiceSteps=["观察场地，选择红方03号步兵","接管所选步兵","驾驶至金色目标区域","调整瞄准并有效命中蓝方03号","查看状态，退出接管","返回场外控制区","练习完成"];
    const controls=status.panel?[]:status.controls??[];
    return <section className="rmuc-textbook-demo-controls" aria-label="实时演示控制">
      <div className="rmuc-textbook-playback rmuc-basic-controls">{controls.map(c=><button key={c.id} data-world-command={c.id} disabled={c.disabled} onClick={()=>onCommand(c.id)}>{labels[c.id]??c.label}</button>)}</div>
      <div className="rmuc-textbook-metrics">
        <div><span>当前视角</span><strong>{views[status.view]}</strong></div>
        <div><span>当前机器人</span><strong>{status.focus?teamName(status.focus.team)+" "+status.focus.number+"号 · "+(status.focus.manual?"人工接管":"观察"):"无"}</strong></div>
        {t.topic==="basic-take"&&status.focus&&<div><span>接管权限</span><strong>{status.focus.manual?"已接管":status.focus.canTakeControl?"可接管":"不可接管"}</strong></div>}
        {(t.topic==="basic-drive"||t.topic==="basic-aim")&&<><div><span>底盘 / 枪口水平朝向</span><strong>{basic.bodyYaw}° / {basic.weaponYaw}°</strong></div><div><span>枪口俯仰 / 摄像机水平朝向</span><strong>{basic.weaponPitch}° / {basic.cameraYaw}°</strong></div><div><span>距起点</span><strong>{basic.distance.toFixed(2)} m</strong></div></>}
        {(t.topic==="basic-fire"||t.topic==="basic-hud"||t.topic==="basic-practice")&&<><div><span>蓝方03号生命值</span><strong>{basic.targetHp}/{basic.targetMaxHp} HP</strong></div><div><span>有效命中伤害</span><strong>{basic.hit} HP</strong></div></>}
      </div>
      {t.topic==="basic-views"&&(status.view==="all"||status.view==="top")&&<p className="rmuc-teaching-legend">金色圈：红方03号步兵</p>}
      {(t.topic==="basic-drive"||t.topic==="basic-aim")&&<p className="rmuc-teaching-legend"><span style={{color:"#e1be75"}}>金色：底盘方向</span><span style={{color:"#8bd9ff"}}>蓝色：枪口方向</span><span>白色：实际路径</span></p>}
      <p role="status" className="rmuc-textbook-practice">{t.error??(t.topic==="basic-practice"?(t.done?"练习完成":!basic.manual?"开始实践后独立完成任务。":practiceSteps[Math.min(6,Math.max(0,t.step))]):t.finished?"演示结束":t.paused?"已暂停":basic.manual?"亲自操作":"演示中")}</p>
      {basic.input.length>0&&<p className="rmuc-teaching-legend" aria-label="实时输入">{basic.input.map(key=>key.replace(/^Key/,"").replace(/Left$|Right$/,"")).join(" · ")}</p>}
    </section>;
  }
  return <section className="rmuc-textbook-demo-controls" aria-label="实时演示控制">
    {!isIntroTopic(t.topic)&&<p className="rmuc-teaching-legend"><span>蓝色区域：蓝侧仿真检测近似范围</span><span>红/蓝光环：对应机器人有效激活</span></p>}
    <div className="rmuc-textbook-playback">
      <button data-world-command={action} disabled={!!t.finished||!!t.error} onClick={()=>onCommand(action)}>{label}</button>
      <button data-world-command="replay" onClick={()=>onCommand("replay")}>重播</button>
      <span role="status">{t.error??(t.done?"练习完成":t.finished?"演示结束":t.paused?"已暂停":"演示中")}</span>
    </div>
    {isIntroTopic(t.topic)&&status.match&&<div className="rmuc-textbook-metrics">
      {t.topic==="intro-lineup"&&<><div><span>当前观察对象</span><strong>{status.focus?teamName(status.focus.team)+" "+status.focus.number+"号 "+robotNames[status.focus.kind]:"全场"}</strong></div><div><span>地面机器人（红 / 蓝）</span><strong>{status.match.sides.red.robots.length} / {status.match.sides.blue.robots.length} 台</strong></div></>}
      {t.topic==="intro-field"&&<div><span>当前观察位置</span><strong>{["整体战场","红方基地","红方前哨站","红方科技核心","红方能量机关","俯视全场"][Math.max(0,t.step)]}</strong></div>}
      {(t.topic==="intro-flow"||t.topic==="intro-outcome")&&<><div><span>比赛阶段</span><strong>{status.countdown?"虚拟倒计时 "+status.countdown+" 秒":status.match.phase==="ready"?"准备阶段":status.match.phase==="running"?"正式比赛":"比赛结束"}</strong></div><div><span>比赛剩余时间</span><strong>{Math.floor(status.match.seconds/60)}:{String(status.match.seconds%60).padStart(2,"0")}</strong></div></>}
      {t.topic==="intro-outcome"&&<>{(["red","blue"] as const).map(team=><div key={team}><span>{teamName(team)} · 基地生命值 / 控制度</span><strong>{status.match!.sides[team].base} HP / {status.match!.sides[team].control}</strong></div>)}<div><span>裁判结算</span><strong>{status.match.phase!=="finished"?"未结束":status.match.winner==="draw"?"平局":status.match.winner?teamName(status.match.winner)+"胜利":"—"}</strong></div></>}
    </div>}
    {!isIntroTopic(t.topic)&&area&&side&&<div className="rmuc-textbook-metrics">
      <div><span>蓝侧前哨阵地</span><strong>{teamName(area.controller)}{area.full?"完全控制":"临时控制"}</strong></div>
      <div><span>有效激活</span><strong>{area.activated.red&&area.activated.blue?"红方、蓝方":area.activated.red?"红方":area.activated.blue?"蓝方":"无"}</strong></div>
      <div><span>{area.contested?"争夺暂停":area.progressing?area.full?"临时控制累计":"完全控制累计":area.progress>0?"进度回退":"控制转换进度"}</span><strong>{(area.progress/10).toFixed(1)} / 5 秒</strong><progress aria-label="阵地控制转换进度" max={50} value={area.progress}/></div>
      <div><span>前哨站建筑</span><strong>{side.outpost>0?teamName(side.outpostOwner)+"拥有 · "+side.outpost+" HP":"已击毁 · 0 HP"}</strong></div>
      {t.topic==="activation"&&<div><span>红方几何接触</span><strong>{t.contact?"在区内":"在区外"}</strong></div>}
      {t.topic==="benefit"&&<><div><span>红方中央高地防御增益</span><strong>{t.centralDefense?"25%":"未获得"}</strong></div><div><span>蓝方步兵生命值</span><strong>{t.blueHp}/{t.blueMaxHp} HP</strong></div></>}
    </div>}
    {t.topic==="practice"&&<p className="rmuc-textbook-practice" role="status">{t.done?"练习完成：蓝方恢复完全控制，前哨站仍归蓝方。":t.captured?"已取得临时控制。撤离后等待蓝方恢复完全控制。":status.robot?"前往金色标记，保持有效激活直至取得临时控制。":point.observe}</p>}
  </section>;
}
function ArenaRadar({status}:{status:ArenaStatus}){
  const map=status.radarMap;if(!map)return null;
  return <aside className="rmuc-radar" aria-label="雷达地图">
    <strong>{map.perspective==="all"?"全局雷达地图":teamName(map.perspective)+"雷达情报"}</strong>
    <svg viewBox="0 0 280 150" role="img" aria-label="红蓝双方机器人位置">
      <image href={map.image} width="280" height="150"/>
      {map.tracks.map(r=><g key={r.id} transform={"translate("+((14-r.x)*10)+" "+((7.5-r.z)*10)+")"} opacity={r.stale?.45:1}><title>{teamName(r.team)}{r.number}号</title><circle r="6.5" fill={r.team==="red"?"#dc4747":"#2585d9"}/><text textAnchor="middle" dominantBaseline="central" fill="white" fontSize="7" fontWeight="bold">{r.number}</text></g>)}
    </svg>
    {Object.entries(map.summary).map(([team,r])=><span key={team}>{team==="red"?"红方":"蓝方"}雷达 · {r.doubleUntil>0?"双倍易伤 "+r.doubleUntil+" 秒":"剩余机会 "+r.opportunities}</span>)}
  </aside>;
}

const INITIAL_STATUS:ArenaStatus={view:"first",robot:null,nearby:null};
const PHASE_LABELS:Record<ArenaLoadProgress["phase"],string>={program:"初始化三维程序",download:"下载战场资源",verify:"解压与完整性校验",parse:"解析模型",terrain:"生成地形与地图",initialize:"初始化机器人与机关",firstFrame:"准备首个画面"};
function TouchJoystick({controller,resetRef}:{controller:RefObject<ArenaController|null>;resetRef:RefObject<()=>void>}){
  const owner=useRef<number|null>(null),base=useRef<HTMLDivElement>(null),thumb=useRef<HTMLSpanElement>(null);
  function reset(){
    const id=owner.current;owner.current=null;
    if(thumb.current)thumb.current.style.transform="";
    if(id!==null&&base.current?.hasPointerCapture(id))base.current.releasePointerCapture(id);
  }
  useEffect(()=>{resetRef.current=reset;return()=>{const id=owner.current;if(id!==null)controller.current?.move(id,null);reset();resetRef.current=()=>{};};},[controller,resetRef]);
  function update(event:ReactPointerEvent<HTMLDivElement>,begin=false){
    const rect=event.currentTarget.getBoundingClientRect(),radius=rect.width*.33;
    const vector=joystickVector(event.clientX-rect.left-rect.width/2,event.clientY-rect.top-rect.height/2,radius);
    if(!controller.current?.move(event.pointerId,vector,begin,event.timeStamp))return false;
    if(thumb.current)thumb.current.style.transform=`translate(${vector.r*radius}px,${-vector.f*radius}px)`;
    return true;
  }
  function end(event:ReactPointerEvent<HTMLDivElement>){if(owner.current!==event.pointerId)return;controller.current?.move(event.pointerId,null,false,event.timeStamp);reset();}
  return <div className="rmul3d-joystick" ref={base} aria-label="移动摇杆"
    onPointerDown={event=>{if(event.button!==0||owner.current!==null)return;event.preventDefault();if(update(event,true)){owner.current=event.pointerId;event.currentTarget.setPointerCapture(event.pointerId);}}}
    onPointerMove={event=>{if(owner.current===event.pointerId&&!update(event))reset();}}
    onPointerUp={end} onPointerCancel={end} onLostPointerCapture={end}><span ref={thumb}/></div>;
}
export default function PixelJijiaArenaPage() {
  const location=useLocation();
  const navigate=useNavigate();
  const returnTo=getExperienceReturnTo(location.state);
  const pixelReturn=getPixelReturn(location.state);
  const mountRef = useRef<HTMLDivElement>(null);
  const controller=useRef<ArenaController | null>(null);
  const resetTouch=useRef<()=>void>(()=>{});
  // Progress belongs to the authenticated session, not to the lifetime of the
  // renderer. Existing course records stay in the existing progress table.
  const identity=useRef<number|null|undefined>(undefined);
  const lessonOwner=useRef<number|null|undefined>(undefined);
  const previousLesson=useRef<ArenaStatus["teaching"]>(undefined);
  const progressAbort=useRef<AbortController|null>(null);
  type CourseId="guided-territory"|"basic-control"|"resource-cycle";
  const completedRef=useRef<ReadonlySet<CourseId>>(new Set());
  const [completed,setCompleted]=useState<ReadonlySet<CourseId>>(completedRef.current);
  const territoryCompleted=completed.has("guided-territory"),basicCompleted=completed.has("basic-control"),resourceCompleted=completed.has("resource-cycle");
  const [saveError,setSaveError]=useState<CourseId|null>(null);
  function markCompleted(value:ReadonlySet<CourseId>){
    completedRef.current=value;setCompleted(value);controller.current?.territoryCompleted(value.has("guided-territory"));
  }
  async function saveCourse(courseId:CourseId){
    const owner=lessonOwner.current;
    if(owner===undefined||owner!==identity.current)return;
    const finish=()=>markCompleted(new Set([...completedRef.current,courseId]));
    if(owner===null){finish();return;}
    const abort=new AbortController();progressAbort.current?.abort();progressAbort.current=abort;
    setSaveError(null);
    try{
      const row=await apiRequest<{completed:boolean}>("/api/rmuc-academy/progress",{method:"PUT",body:{courseId,version:1,position:1,completed:true},signal:abort.signal});
      if(!abort.signal.aborted&&identity.current===owner&&row.completed)finish();
    }catch{if(!abort.signal.aborted&&identity.current===owner)setSaveError(courseId);}
  }
  function receiveStatus(value:ArenaStatus){
    const old=previousLesson.current,next=value.teaching;
    if(next&&(!old||next.topic!==old.topic||next.step===-1&&old.step!==-1))lessonOwner.current=identity.current;
    previousLesson.current=next;
    setStatus(value);
    if(next?.done&&!old?.done){
      if(next.topic==="practice")void saveCourse("guided-territory");
      else if(next.topic==="basic-practice")void saveCourse("basic-control");
      else if(next.topic==="resource-practice")void saveCourse("resource-cycle");
    }
  }
  useEffect(()=>{
    let active=true;
    let load:AbortController|null=null;
    function account(user:{id:number}|null){
      if(!active)return;
      const next=user?.id??null,old=identity.current;
      if(old===next)return;
      load?.abort();progressAbort.current?.abort();setSaveError(null);
      identity.current=next;
      if(old===undefined&&previousLesson.current)lessonOwner.current=next;
      else if(old!==undefined&&previousLesson.current)controller.current?.explore();
      markCompleted(new Set());
      if(next===null)return;
      const abort=new AbortController();load=abort;
      void apiRequest<{courseId:string;version:number;completed:boolean}[]>("/api/rmuc-academy/progress",{signal:abort.signal,cache:"no-store"}).then(rows=>{
        if(!active||abort.signal.aborted||identity.current!==next)return;
        const saved=new Set(completedRef.current);
        for(const id of ["guided-territory","basic-control","resource-cycle"] as const)if(rows.some(r=>r.courseId===id&&r.version===1&&r.completed))saved.add(id);
        markCompleted(saved);
      }).catch(()=>{});
    }
    const off=subscribeAuthStateChange(account);
    void getOptionalCurrentUser().then(account).catch(()=>{});
    return()=>{active=false;off();load?.abort();progressAbort.current?.abort();};
  },[]);
  const [status, setStatus] = useState<ArenaStatus>(INITIAL_STATUS);
  const [attempt,setAttempt]=useState(0);
  const [loading, setLoading] = useState(true);
  const [progress,setProgress]=useState<ArenaLoadProgress>({phase:"program"});
  const settingsRef=useRef(DEFAULT_ARENA_SETTINGS);
  const [exportedCount,setExportedCount]=useState(0);
  useEffect(()=>{const value=loadArenaSettings();settingsRef.current=value;},[]);
  function updateSettings(value:ArenaSettings){settingsRef.current=value;saveArenaSettings(value);controller.current?.settings(value);}
  const [error, setError] = useState("");
  const analysis=new URLSearchParams(location.search).get("experiment")==="1";
  const [experimentOpen,setExperimentOpen]=useState(analysis);
  const [strategies,setStrategies]=useState({red:defaultStrategy(),blue:defaultStrategy()});
  const [seed,setSeed]=useState("2061");
  const [pairs,setPairs]=useState("1");
  const experimentRunning=!!status.experiment?.running;
  const validConfig=seed!==""&&Number.isInteger(Number(seed))&&Number(seed)>=0&&Number(seed)<=0xffffffff&&pairs!==""&&Number.isInteger(Number(pairs))&&Number(pairs)>=1&&Number(pairs)<=20;

  function retry(){
    previousLesson.current=undefined;setStatus(INITIAL_STATUS);setProgress({phase:"program"});setError("");setLoading(true);setAttempt(a=>a+1);
  }
  function canLeave(){
    const unsaved=(status.experiment?.results.length??0)>exportedCount;
    return !(experimentRunning||unsaved||status.match?.phase==="running")||window.confirm(experimentRunning||unsaved?"离开战场将丢失当前实验或未导出的结果，确定离开？":"当前比赛尚未结束，确定离开战场？");
  }
  function exitToMenu(){
    if(!canLeave())return;
    navigate(returnTo,{state:returnTo==="/pixel-jijia"&&pixelReturn?{pixelReturn}:undefined});
  }

  const exitRef=useRef(exitToMenu);exitRef.current=exitToMenu;
  useEffect(() => {
    const host = mountRef.current;
    if (!host) return;
    let active = true;
    const importStarted=performance.now();
    function fail(message:string){
      if(!active)return;
      setLoading(false);setError(message);
      queueMicrotask(()=>{if(active){controller.current?.dispose();controller.current=null;}});
    }
    void import("~/lib/rmuc-3d-scene").then(({ mountArena }) => {
      if (!active) return;
      performance.measure("arena:import",{start:importStarted,end:performance.now()});
      controller.current = mountArena(
        host,settingsRef.current,
        value=>{if(active)setProgress(value);},
        () => {
          if(!active)return;
          const arena=controller.current;
          if(!arena)return;
          arena.settings(settingsRef.current);arena.territoryCompleted(completedRef.current.has("guided-territory"));
          setLoading(false);
        },
        fail,
        value=>{if(active)receiveStatus(value);},
        ()=>resetTouch.current(),
        updateSettings,
        ()=>exitRef.current(),
      );
    }).catch(() => fail("当前设备无法打开三维场景，请重试"));
    return () => {
      active = false;
      controller.current?.dispose();
      controller.current = null;
    };
  }, [attempt]);

  const teaching=status.teaching;
  const guided=!!teaching;
  const basic=!!teaching&&isBasicTopic(teaching.topic),resource=!!teaching&&isResourceTopic(teaching.topic);
  const topicIndex=teaching?TEXTBOOK_POINTS.findIndex(p=>p.id===teaching.topic):-1;
  const point=TEXTBOOK_POINTS[topicIndex];
  useEffect(()=>{
    if(!point)return;
    const previous=document.title;document.title=point.number+" "+point.title+" | RMUC 2027 交互教材";
    return()=>{document.title=previous;};
  },[point]);
  function selectTopic(id:TextbookTopic){controller.current?.teach(id);window.scrollTo(0,0);}
  const exploring=!guided&&!status.robot&&status.match?.phase==="ready"&&!status.countdown;
  const playing = status.view === "first", flying=status.view==="third";
  const firstPerson=playing||status.view==="ai-first";
  const focus=status.focus;
  const disabled = loading || !!error;
  const showTouch=!status.panel&&!status.paused&&!disabled&&!status.countdown&&!experimentRunning&&!experimentOpen&&(flying||playing&&status.match?.stance?.control!=="auto"&&!status.match?.revival?.dead&&status.match?.phase!=="finished");

  const configFields=<>
    <StrategyEditor label="红方 A" value={strategies.red} onChange={red=>setStrategies(s=>({...s,red}))} disabled={experimentRunning||status.match?.phase==="running"}/>
    <StrategyEditor label="蓝方 B" value={strategies.blue} onChange={blue=>setStrategies(s=>({...s,blue}))} disabled={experimentRunning||status.match?.phase==="running"}/>
    <div className="rmul3d-experiment-config"><label>起始种子<input aria-label="起始种子" type="number" min="0" max="4294967295" step="1" value={seed} disabled={experimentRunning} onChange={e=>setSeed(e.target.value)}/></label><label>配对数<input aria-label="配对数" type="number" min="1" max="20" step="1" value={pairs} disabled={experimentRunning} onChange={e=>setPairs(e.target.value)}/></label><span>{Number(pairs)*2} 场 · 每对交换红蓝</span></div>
  </>;
  return (
    <main data-teaching-topic={teaching?.topic} data-teaching-finished={teaching?.finished} data-touch-controls={showTouch} data-territory-completed={territoryCompleted} data-basic-completed={basicCompleted} data-resource-completed={resourceCompleted} data-world-view={status.view} data-world-mode={guided?"teaching":exploring?"explore":"match"} data-teaching-step={teaching?.step} data-teaching-done={teaching?.done} data-teaching-captured={teaching?.captured} data-teaching-paused={teaching?.paused} data-world-driving={!!status.robot} data-world-progress={status.match?.sides.blue.outpostArea.progress} data-world-contested={status.match?.sides.blue.outpostArea.contested} data-world-controller={status.match?.sides.blue.outpostArea.controller} data-world-full={status.match?.sides.blue.outpostArea.full} data-world-seconds={status.match?.seconds} data-world-outpost={status.match?.sides.blue.outpost} className={"rmul3d"+(guided?" rmuc-textbook":"")}>
      {teaching&&point&&<>
        <header className="rmuc-textbook-header">
          <div><p>RMUC 2027 交互教材 / 第 {point.chapter} 章 · {TEXTBOOK_CHAPTERS[point.chapter-1].title} / {point.section}</p><h1>{point.number} {point.title}</h1></div>
          <div className="rmuc-textbook-pagination">
            <button onClick={()=>selectTopic(TEXTBOOK_POINTS[topicIndex-1].id)} disabled={topicIndex===0||TEXTBOOK_POINTS[topicIndex-1]?.chapter!==point.chapter}>上一节</button>
            <button onClick={()=>selectTopic(TEXTBOOK_POINTS[topicIndex+1].id)} disabled={topicIndex===TEXTBOOK_POINTS.length-1||TEXTBOOK_POINTS[topicIndex+1]?.chapter!==point.chapter}>下一节</button>
            <button onClick={()=>controller.current?.explore()}>返回控制区</button>
          </div>
        </header>
        <TextbookNavigation topic={teaching.topic} onSelect={selectTopic}/>
        <TextbookArticle status={status}/>
      </>}
      <div className="rmuc-demo-column">
      {guided&&<h2 className="rmuc-demo-title">实时交互演示</h2>}
      <section className="rmul3d-stage" aria-label={guided?"教材实时三维演示":"RMUC 2027 三维训练战场"}>
        <div ref={mountRef} className="rmul3d-canvas" data-ready={!disabled} />

        {loading && !error && <div className="rmul3d-loading"><div className="rmul3d-load-content"><div className="rmul3d-load-brand"><span>TARS-GO</span><b>RMUC 2027</b></div><strong key={progress.phase} role="status">{PHASE_LABELS[progress.phase]}</strong>{progress.phase==="download"&&<><progress aria-label="资源下载进度" max={progress.total} value={progress.total===undefined?undefined:progress.received}/><span>{((progress.received??0)/1000000).toFixed(1)} MB{progress.total!==undefined?` / ${(progress.total/1000000).toFixed(1)} MB · ${Math.min(100,Math.floor((progress.received??0)/Math.max(1,progress.total)*100))}%`:""}</span></>}<button onClick={exitToMenu}>取消</button></div></div>}
        {error && <div className="rmul3d-error"><span role="alert">{error}</span><button onClick={retry}>重试</button><button onClick={()=>controller.current?.explore()}>返回探索</button></div>}
        {saveError&&<div className="rmul3d-save-error" role="alert">进度未保存 <button onClick={()=>void saveCourse(saveError)}>重试</button></div>}
        {!disabled&&<>
        {!guided&&!experimentRunning&&!status.atControl&&status.match&&(status.match.phase!=="ready"||focus||status.countdown)&&<ArenaScore status={status}/>}
        {!guided&&!experimentRunning&&focus&&!status.panel&&<RobotTelemetry status={status}/>}
        {status.radarVisible&&!guided&&!status.panel&&!experimentRunning&&<ArenaRadar status={status}/>}
        {!experimentRunning&&!experimentOpen&&status.panel==="teaching"&&<section className="rmuc-command-panel rmuc-catalog" aria-label="教学目录"><header><h2>RMUC 2027 教学目录</h2><button data-world-command="close" onClick={()=>controller.current?.command("close")}>返回</button></header><ol>{TEXTBOOK_CHAPTERS.map((chapter,i)=><li key={chapter.title}><div><strong>{chapter.title}</strong><span>{chapter.summary}</span></div>{chapter.sections?<button data-chapter={i+1} onClick={()=>selectTopic(chapter.sections![0].points[0].id)}>{(i===3&&territoryCompleted||i===1&&basicCompleted||i===2&&resourceCompleted)?"重新练习":"开始学习"}</button>:<small>待开放</small>}</li>)}</ol></section>}
        {!experimentRunning&&!experimentOpen&&status.panel&&status.panel!=="teaching"&&<section className="rmuc-command-panel" aria-label={status.panel==="robots"?"机器人选择":status.panel==="settings"?"比赛设置":"比赛操作"}><header><h2>{status.panel==="robots"?"机器人选择":status.panel==="settings"?"比赛设置":"比赛操作"}</h2><button data-world-command="close" onClick={()=>controller.current?.command("close")}>返回</button></header><div className="rmuc-command-grid">{status.controls?.filter(c=>c.id!=="close").map(c=><button key={c.id} data-world-command={c.id} aria-pressed={c.selected} title={c.label} disabled={c.disabled} onClick={()=>controller.current?.command(c.id)}>{c.label}{c.detail&&<small>{c.detail}</small>}</button>)}</div></section>}
        {!guided&&!experimentRunning&&!experimentOpen&&!status.panel&&!!status.controls?.length&&<nav className="rmuc-command-bar" aria-label="战场操作">{status.controls.map(c=>{const label=c.label;return <button key={c.id} data-world-command={c.id} title={label} disabled={c.disabled} onClick={()=>controller.current?.command(c.id)}>{label}</button>;})}</nav>}
        {!status.panel&&!experimentRunning&&!guided&&playing&&!focus&&<div className="rmuc-movement-help">WASD 移动 · 鼠标转向 · Shift 加速 · Esc 释放鼠标</div>}
        <div className="rmul3d-hud">
        <div className="rmul3d-actions">
        {showTouch&&!flying&&<button className="rmul3d-ground-boost" type="button" aria-label="加速" title="加速"
          onPointerDown={event=>{if(event.button!==0)return;event.preventDefault();event.currentTarget.setPointerCapture(event.pointerId);controller.current?.touchAction(event.pointerId,"ShiftLeft",true,event.timeStamp);}}
          onPointerUp={event=>controller.current?.touchAction(event.pointerId,"ShiftLeft",false,event.timeStamp)}
          onPointerCancel={event=>controller.current?.touchAction(event.pointerId,"ShiftLeft",false,event.timeStamp)}
          onLostPointerCapture={event=>controller.current?.touchAction(event.pointerId,"ShiftLeft",false,event.timeStamp)}><ControlIcon kind="boost"/></button>}
        {showTouch&&flying&&<div className="rmul3d-flight-actions">{([["Space","上升"],["ShiftLeft","下降"],["ControlLeft","加速"]] as const).map(([key,label])=><button key={key} type="button" aria-label={label} title={label}
          onPointerDown={event=>{if(event.button!==0)return;event.preventDefault();event.currentTarget.setPointerCapture(event.pointerId);controller.current?.touchAction(event.pointerId,key,true,event.timeStamp);}}
          onPointerUp={event=>controller.current?.touchAction(event.pointerId,key,false,event.timeStamp)}
          onPointerCancel={event=>controller.current?.touchAction(event.pointerId,key,false,event.timeStamp)}
          onLostPointerCapture={event=>controller.current?.touchAction(event.pointerId,key,false,event.timeStamp)}><ControlIcon kind={key==="Space"?"up":key==="ShiftLeft"?"down":"boost"}/></button>)}</div>}
        {(!teaching||basic||resource)&&!disabled && !status.paused && playing && status.robot && status.match?.phase==="running" && !status.match.revival?.dead && status.match.stance?.control!=="auto" && <button type="button" className="rmul3d-fire" aria-label="开火" aria-disabled={!status.match.canFire}
          onPointerDown={event=>{if(event.button!==0)return;event.preventDefault();event.currentTarget.setPointerCapture(event.pointerId);controller.current?.fire("button:"+event.pointerId,true);}}
          onPointerUp={event=>controller.current?.fire("button:"+event.pointerId,false)}
          onPointerCancel={event=>controller.current?.fire("button:"+event.pointerId,false)}
          onLostPointerCapture={event=>controller.current?.fire("button:"+event.pointerId,false)}><ControlIcon kind="fire"/></button>}
        </div>
        {showTouch&&<div className="rmul3d-touch"><TouchJoystick controller={controller} resetRef={resetTouch}/></div>}
        </div>
        {!disabled && firstPerson && status.match?.phase==="running" && (status.match.thermalLock==="cooling"||!!status.match.dart?.blind) && <div className="rmul3d-thermal-lock" role="status" aria-label="图传中断"><ControlIcon kind="fire"/></div>}
        {!disabled && firstPerson && (!focus||focus.sight&&status.match!.hp>0) && status.match?.thermalLock!=="cooling"&&!status.match?.dart?.blind && <svg className="rmul3d-crosshair" viewBox="0 0 40 40" aria-hidden="true"><path d="M20 3v10m0 14v10M3 20h10m14 0h10" stroke="currentColor" strokeWidth="1.6" fill="none"/><circle cx="20" cy="20" r="1.5" fill="currentColor"/>{status.impact&&<path key={status.impact.serial} className={"rmul3d-impact "+status.impact.kind} d="m8 8 6 6m12 12 6 6M32 8l-6 6M14 26l-6 6" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" fill="none"/>}</svg>}
        {analysis&&experimentRunning&&!experimentOpen&&<div className="rmul3d-experiment-progress"><span>实验 {status.experiment!.completed+1}/{status.experiment!.total} · {Math.floor(status.experiment!.elapsed)}s</span><button onClick={()=>setExperimentOpen(true)}>进度</button><button onClick={()=>controller.current?.cancelExperiment()}>停止</button></div>}
        {analysis&&experimentOpen&&<aside className="rmul3d-help rmul3d-experiment" aria-label="策略与实验">
          <button className="rmul3d-close" onClick={()=>setExperimentOpen(false)} aria-label="关闭实验">×</button>
          <h2>策略与实验</h2>
          <details><summary>场地与规则来源</summary><p><a href="https://bbs.robomaster.com/article/1970956" target="_blank" rel="noreferrer">官方 CAD</a> · <a href="https://github.com/hxyulin/rm-map-tools/releases/tag/rm2027-assets-20261015" target="_blank" rel="noreferrer">模型转换</a> · CC BY-NC-SA 4.0</p></details>
          {status.match?.armor?.canFortify&&<form onSubmit={e=>{e.preventDefault();const d=new FormData(e.currentTarget);controller.current?.armorFortify(Number(d.get("x")),Number(d.get("y")));}}><label>装甲坐标 X<input name="x" type="number" step="any" required/></label><label>Y<input name="y" type="number" step="any" required/></label><button>设置强化区域</button></form>}
          {configFields}
          {experimentRunning?<><progress max={status.experiment!.total*420} value={Math.min(status.experiment!.total*420,status.experiment!.completed*420+status.experiment!.elapsed)}/><button onClick={()=>controller.current?.cancelExperiment()}>停止实验</button></>:<div className="rmul3d-presets"><button disabled={!validConfig||status.match?.phase==="running"} onClick={()=>{if(controller.current?.configureSeed(Number(seed))&&controller.current.configureStrategies(strategies)){setExperimentOpen(false);controller.current.start();}}}>开始单局训练</button><button disabled={!validConfig||status.match?.phase==="running"} onClick={()=>{if((status.experiment?.results.length??0)>exportedCount&&!window.confirm("开始新实验将覆盖未导出的结果，确定继续？"))return;if(controller.current?.startExperiment({seed:Number(seed),pairs:Number(pairs),strategies})){setExportedCount(0);}}}>运行配对实验</button></div>}
          {status.experiment&&<ExperimentResults progress={status.experiment} onExport={()=>setExportedCount(status.experiment!.results.length)}/>}
        </aside>}
        {analysis&&!experimentOpen&&!experimentRunning&&<button className="rmul3d-analysis-open" onClick={()=>setExperimentOpen(true)}>策略实验</button>}
        {analysis&&<button className="rmul3d-analysis-exit" onClick={exitToMenu}>退出</button>}
        </>}
      </section>
      {basic&&status.match&&(status.match.phase!=="ready"||focus)&&<div className="rmuc-basic-hud">
        <ArenaScore status={status}/>
        {focus&&<RobotTelemetry status={status}/>}
      </div>}
      {teaching&&<TextbookDemo status={status} onCommand={id=>controller.current?.command(id)}/>}

      </div>
    </main>
  );
}
