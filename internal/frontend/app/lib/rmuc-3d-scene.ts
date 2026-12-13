import {isIntroTopic,isBasicTopic,isResourceTopic,type TextbookTopic} from "./rmuc-textbook";
import {createMatchAudio,eventCue,audioVisible} from "./rmuc-3d-audio";
import {createDirector,type Shot} from "./rmuc-3d-director";
import {createEventFeed} from "./rmuc-3d-events";
import {readRobotSight, readRobotView,followOffset,translatedOrbit} from "./rmuc-3d-spectator";
import {createRobotFeedback} from "./rmuc-3d-robot-feedback";
import { GROUND_ROSTER, groundIdentity } from "./rmuc-3d-identity";
import {airPadCenters,createAirSystem,type AirVehicle} from "./rmuc-3d-air";
import {validExperiment,roundConfig,createRoundTelemetry,summarizeRound,type ExperimentConfig,type ExperimentProgress,type ExperimentRound,type TaskDecision} from "./rmuc-3d-experiment";
import {chooseTask,defaultStrategy,validStrategy,aiSample,aiBurst,aiFireDelay,aiDartPlan,type Strategy,type TaskCandidate,type TaskKind,type WeightKey} from "./rmuc-3d-strategy";
import {type RadarReport,radarPosition,radarOpportunities,activateRadarDouble,radarVulnerability} from "./rmuc-3d-radar";
import { ArenaClock, SIM_STEP_MS, PATH_CHECKS_PER_STEP } from "./rmuc-3d-clock";
import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { frameArena, lookDirection, turnView, flightBounds, flightStep } from "./rmuc-3d-camera";
import { CAD_MODELS } from "./rmul-3d-cad-assets";
import { CORE_ASSET, DART_ASSET, MECHANISM_ASSET, installCoreGeometry, installMechanisms, type Team } from "./rmuc-3d-mechanisms";
import { BASE_MAX_HP, OUTPOST_MAX_HP, createMatch, startMatch, updateMatch, damageTarget, robotDefense, activeZone, purchaseAmmo, canPurchaseAmmo, purchaseHealth, canPurchaseHealth, remoteHealthCost, canFire, territoryStatus, ammoOffer, revivalStatus, reviveRobot, launcherStatus, installLauncher, removeLauncher, activateRune, runeStatus, runeLights, controlsOutpost, robotLevel, reserveAmmo, driveSpeed, canSpinChassis, chassisStatus, sentryStatus, switchSentry, type SentryMode, type SentryControl, selectSentryControl, sentryCommandCost, markSentry, type InfantryPerformance, selectInfantryPerformance, energyStatus, pickupEnergy, dropEnergy, assemblyStatus, beginAssembly, assemblyAction, cancelAssembly, technologyLevel, infantryCap, logistics, terrainStatus, canDriveRobot, armorStatus,fortifyArmor,recommendedArmorCenter,dartStatus,selectDart,openDart,launchDart,type DartMode, type Difficulty, type Match, type DamageEvent,type MatchEvent } from "./rmuc-3d-match";
import { traceArenaShot, createArenaShotPreparer, SHOT_RANGE, type ShotIndex, arenaHitTarget, bindArmorFrame, aliasArmorFrames } from "./rmuc-3d-shot";
import { applyArenaSurfaceDetail,createArenaContactShadows,createArmorGlow,orientArenaMechanismNormals } from "./rmuc-3d-lighting";
import { createDartVisual } from "./rmuc-3d-dart-visual";
import { createProjectileSystem, projectileSpeed, softGlowTexture } from "./rmuc-3d-projectiles";
import { addRobotPreviews, aimWeapon, previewWeaponAt, bindLauncherModule, setArmorLight, updateRobotWheels } from "./rmuc-3d-robots";
import { ROBOT_APPEARANCE_ASSETS } from "./rmuc-infantry-appearance-assets";
import { createArenaTerrain, moveOnArena, nearestDriveable, supportedHeight, FIELD_HALF_X, FIELD_HALF_Z, PLAYER_RADIUS, type ArenaTerrain } from "./rmuc-3d-terrain";
import { findArenaPath, stepChassis, clearDefeatedPath, turnTowards, angleDelta, type ChassisMotion } from "./rmuc-3d-navigation";
import { ARENA_ZONES, zonesAtPosition, launcherBench, type ZoneId, type ZoneKind } from "./rmuc-3d-zones";
import { createArenaDisplay } from "./rmuc-3d-display";
import { createLake } from "./rmuc-3d-lake";
import { createStadium, STADIUM_WIDTH, STADIUM_DEPTH } from "./rmuc-3d-stadium";
import {createWorldControls,worldButton,type WorldAction,type WorldCommand} from "./rmuc-3d-world-controls";
import { createTerritoryTeachingVisuals,createTerritoryMatchVisuals,createBasicTeachingVisuals } from "./rmuc-3d-teaching-visual";
import { arenaPixelRatio, createArenaQualityCalibration, DEFAULT_ARENA_SETTINGS, type ArenaSettings } from "./rmuc-3d-settings";
import {boundedMove,movementIntent,ZERO_MOVE,type MoveVector} from "./rmuc-3d-input";

export type FieldView = "all" | "red" | "blue" | "top";
export type ArenaView = FieldView | "first" | "third" | "follow" | "ai-first" | "detail";
type MapTrack={id:string;number:string;team:Team;x:number;z:number;progress:number;localized:boolean;stale:boolean};
type RadarSummary={opportunities:number;doubleUntil:number;encryptionLevel:number};
type RadarMap={image:string;perspective:"all"|Team;tracks:MapTrack[];summary:Partial<Record<Team,RadarSummary>>};
type RobotStatus={id:string;number:string;kind:"heavy"|"infantry"|"sentry";hp:number;maxHp:number;detail?:{level:number;powerOff:boolean;launcherLocked:boolean;revival:number|null;weak:boolean;immune:boolean;damage:number}};
type SideStatus = { base:number; baseMaxHp:number; outpost:number; outpostMaxHp:number; baseDamage:number;outpostDamage:number;coins:number|null;technology:number|null;robots:RobotStatus[];outpostOwner:Team; control:number; outpostArea:ReturnType<typeof territoryStatus>; baseArea:ReturnType<typeof territoryStatus> };
type HeatSample={at:number;heat:number;limit:number};
type ResourceObservation={cooling:number;cap:number;logistics:number;supply:boolean;contact:boolean;received:number;healed:number;credited:number;shotDamage:number;history:readonly HeatSample[];profiles?:{id:string;hp:number;power:number;heat:number;cooling:number;performance:InfantryPerformance|null}[]};
export type TeachingStatus = {topic:TextbookTopic;step:number;done:boolean;finished?:boolean;error?:string;paused?:boolean;captured?:boolean;contact?:boolean;centralDefense?:boolean;blueHp?:number;blueMaxHp?:number;basic?:{manual:boolean;hit:number;targetHp:number;targetMaxHp:number;distance:number;bodyYaw:number;weaponYaw:number;weaponPitch:number;cameraYaw:number;input:string[]};resources?:ResourceObservation};
export type ArenaStatus = { controls?:Omit<WorldCommand,"run">[]; panel?:"settings"|"actions"|"robots"|"teaching"|null; radarVisible?:boolean; atControl?:boolean; paused?:boolean; teaching?:TeachingStatus; impact?:{kind:"damage"|"contact";serial:number};sound?:boolean; director?:boolean;canDirect?:boolean;countdown?:number;flightSpeed?:number; events?:ReturnType<ReturnType<typeof createEventFeed>["view"]>; experiment?:ExperimentProgress; air?:ReturnType<ReturnType<typeof createAirSystem>["view"]>; radarMap?:RadarMap; view: ArenaView; focus?: {id:string;number:string;kind:RobotStatus["kind"];team:Team;manual:boolean;sight:boolean;demand:number;spin:boolean;canSpin:boolean;canTakeControl:boolean}; selected?:string|null; robot: string | null; nearby: string | null; match?: { phase: Match["phase"]; seconds: number; winner: Match["winner"]; sides: Record<Team,SideStatus>; coins: number; ammo: number; reserve:number; power:ReturnType<typeof chassisStatus>|null; stance:ReturnType<typeof sentryStatus>; performance:InfantryPerformance|null; hp: number; level:number; xp:number|null; buff: number; rune:ReturnType<typeof runeStatus>|null; canBuy: boolean; canFire: boolean; heat: number; heatLimit: number; thermalLock: false|"cooling"|"permanent"; pendingAmmo: number; pendingHeal: number; healCost: number; canHeal: boolean; maxHp: number; ammoCount:number; ammoCost:number; revival:ReturnType<typeof revivalStatus>|null; launcher:ReturnType<typeof launcherStatus>|null; energy:ReturnType<typeof energyStatus>|null; technology:ReturnType<typeof assemblyStatus>|null; dart:ReturnType<typeof dartStatus>|null; armor:ReturnType<typeof armorStatus>|null; terrain:ReturnType<typeof terrainStatus>|null } };
export type ArenaLoadProgress = { phase:"program"|"download"|"verify"|"parse"|"terrain"|"initialize"|"firstFrame"; received?:number; total?:number };
export interface ArenaController {
  explore:()=>void;
  teach:(topic:TextbookTopic)=>void;
  command:(id:string)=>void;
  territoryCompleted:(value:boolean)=>void;
  view: (side: ArenaView) => void;
  director: (enabled:boolean)=>void;
  cancelStart:()=>void;
  interact: () => void;
  observe:(id:string)=>void;
  takeControl:()=>void;
  toggleSpin:()=>void;
  start: () => void;
  configureSeed: (value:number)=>boolean;
  configureStrategies:(value:Record<Team,Strategy>)=>boolean;
  startExperiment:(config:ExperimentConfig)=>boolean;
  cancelExperiment:()=>void;
  radarView:(value:"all"|Team)=>void;
  radarDouble:()=>void;
  airStop:(team:Team)=>void;
  buy: () => void;
  heal: () => void;
  revive: (paid:boolean) => void;
  fire: (source:string,pressed:boolean) => void;
  install: () => void;
  removeLauncher:()=>void;
  pickup: () => void;
  drop: () => void;
  assembly: (level:Difficulty)=>void;
  assemblyStep: (core:Team,step:2|3|4|5|6,angle:number)=>void;
  cancelAssembly:()=>void;
  rune: () => void;
  armorFortify:(x?:number,y?:number)=>void;
  dartSelect:(mode:DartMode)=>void;
  dartOpen:()=>void;
  dartFire:()=>void;
  stance: (mode:SentryMode,enhanced:boolean) => void;
  sentryControl:(mode:SentryControl)=>void;
  sentryMark:(kind: "supply"|"outpost"|"central"|"highpoint")=>void;
  performance:(value:InfantryPerformance)=>void;
  reset: () => void;
  move: (id:number,vector:MoveVector|null,begin?:boolean,at?:number) => boolean;
  touchAction: (id:number,key:string,pressed:boolean,at?:number) => void;
  pause: (paused: boolean) => void;
  settings: (value:ArenaSettings) => void;
  dispose: () => void;
}

type Robot = { object: THREE.Group; position: THREE.Vector3; radius: number; driveable: boolean; name: string; height: number; wheelRadius: number };
const isPlaying = (view: ArenaView) => view === "first";

export function mountArena(
  host: HTMLDivElement,
  initialSettings: ArenaSettings,
  onProgress: (progress:ArenaLoadProgress) => void,
  onReady: () => void,
  onError: (message: string) => void,
  onStatus: (status: ArenaStatus) => void,
  onInputReset:()=>void,
  onSettingsChange:(value:ArenaSettings)=>void,
  onExit:()=>void,
): ArenaController {
  const programStarted=performance.now();
  const reducedMotion=window.matchMedia("(prefers-reduced-motion: reduce)");
  let settings=initialSettings;
  const pixelRatio=()=>arenaPixelRatio(settings.quality,window.devicePixelRatio);
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x0b0e0e);
  scene.fog = new THREE.Fog(0x0b0e0e, 65, 180);
  const camera = new THREE.PerspectiveCamera(72, 1, .025, 400);
  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: "high-performance" });
  let nativeRatio=pixelRatio();
  renderer.setPixelRatio(nativeRatio);
  const qualityCalibration=createArenaQualityCalibration(renderer);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = .99;
  // A small generated environment makes metal surfaces readable without any
  // downloaded textures. Direct lights still determine arena illumination.
  const pmrem = new THREE.PMREMGenerator(renderer);
  const room = new RoomEnvironment();
  const environment = pmrem.fromScene(room, .04, .1, 100, { size: 128 });
  scene.environment = environment.texture;
  scene.environmentIntensity = .58;
  room.dispose();
  pmrem.dispose();
  const canvas = renderer.domElement;
  const traceEnabled=import.meta.env.DEV||(window as Window & {__rmucQA?:boolean}).__rmucQA===true;
  const qaEvents:MatchEvent[]=[],qaDamage:DamageEvent[]=[];
  let qaFrames=0,qaBatches=0,qaFrameMs=0,qaInputSerial=0;
  let qaLastKey:{serial:number;key:string;pressed:boolean;at:number;received:number;appliedTick:number}|undefined;
  if(traceEnabled)Object.defineProperties(canvas,{__qaRenderer:{value:renderer},__qaEvents:{value:qaEvents},__qaDamage:{value:qaDamage}});
  canvas.tabIndex = 0;
  canvas.setAttribute("aria-label", "RMUC 2027 三维战场");
  host.appendChild(canvas);

  const controls = new OrbitControls(camera, canvas);
  controls.enableDamping = true;
  controls.dampingFactor = .12;
  controls.enablePan = true;
  controls.enabled = false;
  const hemisphere=new THREE.HemisphereLight(0xd8e1d9, 0x42413b, .60);scene.add(hemisphere);
  const sun = new THREE.DirectionalLight(0xffe9c8, 2.55);
  sun.position.set(-6, 13, 9);
  scene.add(sun);
  const rim=new THREE.DirectionalLight(0xcbdce6,.95);rim.position.set(7,6,-11);scene.add(rim);
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(STADIUM_WIDTH + 8, STADIUM_DEPTH + 8),
    new THREE.MeshStandardMaterial({ color: 0x252d2b, roughness: .85 }));
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = -.06;
  // Preserve the original projectile plane and its raycast visibility.
  ground.material.colorWrite = ground.material.depthWrite = false;
  scene.add(ground);
  const explorer = new THREE.Vector3();
  // Observer-only concourse between the arena rail and first seating tier.
  // Never extend the CAD support grid or the robot/shot roots.
  let controlZ=FIELD_HALF_Z+1.15;
  const atControl=()=>explorer.z>FIELD_HALF_Z;
  const controlFloor=.09,controlSpawnDistance=2.45;
  const controlFov=()=>Math.max(65,THREE.MathUtils.radToDeg(2*Math.atan(1.40/(controlSpawnDistance*camera.aspect))));
  const tooltip=document.createElement("div");
  tooltip.hidden=true;tooltip.setAttribute("role","tooltip");tooltip.className="rmul3d-world-tooltip";
  host.appendChild(tooltip);
  let hoverPoint:{x:number;y:number}|null=null,hoverKey="";
  function refreshWorldHover(){
    const locked=document.pointerLockElement===canvas;
    const point=locked?{x:0,y:0}:hoverPoint;
    const hit=worldControls?.feedback(point,worldPointer?.command??null);
    canvas.style.cursor=hit&&!hit.disabled?"pointer":"";
    tooltip.hidden=!hit;
    if(!hit||!point){hoverKey="";return;}
    const w=host.clientWidth,h=host.clientHeight;
    const text=hit.label+(hit.description?"： "+hit.description:""),key=[text,point.x,point.y,w,h].join("|");
    if(hoverKey===key)return;hoverKey=key;
    if(tooltip.textContent!==text)tooltip.textContent=text;
    const x=(point.x+1)*w/2,y=(1-point.y)*h/2,half=tooltip.offsetWidth/2+6;
    tooltip.style.left=THREE.MathUtils.clamp(x,half,Math.max(half,w-half))+"px";
    tooltip.style.top=Math.max(tooltip.offsetHeight+8,y-12)+"px";
  }
  function clearWorldHover(){hoverPoint=null;hoverKey="";tooltip.hidden=true;canvas.style.cursor="";invalidate();}
  const stadium = createStadium(renderer.capabilities.getMaxAnisotropy());
  scene.add(stadium);
  const compact = window.matchMedia("(pointer: coarse)").matches;
  let display:ReturnType<typeof createArenaDisplay>|undefined;
  let landscape = createLake(settings.quality,compact);
  scene.add(landscape.lake);

  let disposed = false, ready = false, frame = 0, firstFrameStarted=0;
  const pendingAssets=new Set<THREE.Group>();
  let map: THREE.Group | null = null;
  let fieldBounds: THREE.Box3 | null = null;
  let exhibit: THREE.Group | null = null;
  let terrain: ArenaTerrain | null = null;
  let robots: Robot[] = [];
  let driving: Robot | null = null;
  let observed:Robot|null=null;
  let followTime:number|null=null;
  const followDesired=new THREE.Vector3(),followRendered=new THREE.Vector3();
  const observerRay=new THREE.Raycaster();
  let observerPointer:{id:number;x:number;y:number}|null=null;
  let mechanism: ReturnType<typeof installMechanisms> | null = null;
  let air:ReturnType<typeof createAirSystem>|null=null;
  let dartVisual:ReturnType<typeof createDartVisual>|null=null;
  let shadowTick=-1;
  let contactShadows:ReturnType<typeof createArenaContactShadows>|null=null;
  let armorGlow:ReturnType<typeof createArmorGlow>|null=null;
  let robotFeedback:ReturnType<typeof createRobotFeedback>|null=null;
  let coreGeometry: ReturnType<typeof installCoreGeometry> | null = null;
  let match: Match | null = null;
  const simClock=new ArenaClock();
  let simulationTimer:number|undefined;
  // Rendering must never set the pace of the fixed-step referee. Drain elapsed
  // time in bounded batches between browser tasks, including when RAF stalls.
  function stopSimulation(){
    if(simulationTimer!==undefined)window.clearTimeout(simulationTimer);
    simulationTimer=undefined;
    simClock.pause();
  }
  function queueSimulation(){
    if(simulationTimer!==undefined||disposed||paused||document.hidden||experiment?.running||match?.phase!=="running")return;
    simulationTimer=window.setTimeout(()=>{
      simulationTimer=undefined;
      if(disposed||paused||document.hidden||experiment?.running||match?.phase!=="running")return;
      simClock.deposit(performance.now());
      if(traceEnabled)qaBatches++;
      simClock.run(tick=>simulate(tick)&&!paused,8);
      // Defer expensive draws while draining a delayed frame's tick debt.
      // Render the newest authoritative state once caught up.
      if(simClock.debt<SIM_STEP_MS||paused||match?.phase!=="running")requestFrame();
      else if(frame){cancelAnimationFrame(frame);frame=0;}
      queueSimulation();
    },Math.max(0,SIM_STEP_MS-simClock.debt));
  }
  function resumeSimulation(){
    if(experiment?.running||document.hidden||paused||match?.phase!=="running")return;
    simClock.deposit(performance.now());
    queueSimulation();
  }
  let seed=crypto.getRandomValues(new Uint32Array(1))[0];
  let strategies:Record<Team,Strategy>={red:defaultStrategy(),blue:defaultStrategy()};
  const taskLog:TaskDecision[]=[];
  let experiment:{config:ExperimentConfig;running:boolean;results:ExperimentRound[];telemetry:ReturnType<typeof createRoundTelemetry>|null}|null=null;
  const experimentChannel=new MessageChannel();
  let experimentQueued=false;
  function queueExperiment(){
    if(experiment?.running&&!experimentQueued&&!disposed&&!document.hidden){experimentQueued=true;experimentChannel.port2.postMessage(null);}
  }
  experimentChannel.port1.onmessage=()=>{
    experimentQueued=false;
    if(disposed||!experiment?.running||!match||document.hidden)return;
    simClock.debt+=SIM_STEP_MS*8;
    simClock.run(simulate,8);
    if(match.phase==="finished"){
      experiment.results.push(summarizeRound(match,experiment.config,experiment.results.length,taskLog,experiment.telemetry!));
      if(experiment.results.length===experiment.config.pairs*2){experiment.running=false;publish();invalidate();return;}
      beginExperimentRound();
    }else if(simClock.tick%80===0)invalidate();
    queueExperiment();
  };
  function beginExperimentRound(){
    if(!experiment)return;
    const config=roundConfig(experiment.config,experiment.results.length);
    seed=config.seed;strategies=structuredClone(config.strategies);
    reset();setView("all");experiment.telemetry=createRoundTelemetry(match!);match!.onSpend=experiment.telemetry.spend;start();
  }
  function startExperiment(config:ExperimentConfig){
    if(!ready||!match||countdownEnd||match.phase==="running"||experiment?.running||!validExperiment(config))return false;
    experiment={config:structuredClone(config),running:true,results:[],telemetry:null};
    beginExperimentRound();queueExperiment();return true;
  }
  function cancelExperiment(){
    if(!experiment?.running)return;
    experiment.running=false;reset();
  }
  let radarPerspective:"all"|Team="all";
  let mapImage="";
  const radarOrigins={red:new THREE.Vector3(14.58,2.55,0),blue:new THREE.Vector3(-14.58,2.55,0)};
  const radarRay=new THREE.Raycaster();
  let viewportHeight=1;
  let nextBotTurn = 0;
  let botCursor = 0,combatCursor=0;
  const shotRay = new THREE.Raycaster();
  const projectiles=createProjectileSystem(scene,{
    height:(x,z)=>terrain?.heightAt(x,z)??-Infinity,
    accept:hit=>{
      for(let node:THREE.Object3D|null=hit.object;node;node=node.parent){
        if(node===mechanism?.parts||node===coreGeometry?.group||coreGeometry?.cores.some(c=>node===c.object)||mechanism?.dartBindings.some(b=>node===b.carriage||node===b.door))return false;
        if(node===map||node===ground)return true;
      }
      return false;
    }
  });
  let prepareShots:()=>ShotIndex;
  let poseShotIndex:ShotIndex|undefined;
  const shotIndex=()=>poseShotIndex??=prepareShots();
  const botObserved=new Map<Robot,{position:THREE.Vector3;radius:number}[]>();
  const botPaths = new Map<Robot,{goal:THREE.Vector3;points:THREE.Vector3[];retryAt:number;search?:ReturnType<typeof findArenaPath>;tolerance:number;combat:boolean;maneuver?:CombatManeuver}>();
  const motions=new Map<Robot,ChassisMotion>();

  const defeatedPush=new Map<Robot,number>();
  type CombatManeuver="strafe"|"cover"|"withdraw";
  type ShotIntent={point:THREE.Vector3;object?:THREE.Object3D;previous?:THREE.Vector3;combat?:{target:string;expiresAt:number;yawError:number;pitchError:number}};
  const shotIntents=new Map<Robot,ShotIntent>();
  const combatCadence=new Map<Robot,{nextFire:number;remaining:number;shieldContacts?:Map<string,number>}>();
  const wheels=new Map<Robot,THREE.Object3D[]>();
  let fieldRobots:Robot[]=[];
  const healthGeometry=new THREE.PlaneGeometry(.84,.075);
  const healthMaterials={red:new THREE.MeshBasicMaterial({color:0xff7777,depthWrite:false,toneMapped:false}),blue:new THREE.MeshBasicMaterial({color:0x70baff,depthWrite:false,toneMapped:false}),track:new THREE.MeshBasicMaterial({color:0x18201f,depthWrite:false,toneMapped:false})};
  const healthBars=new Map<Robot,{group:THREE.Group;fill:THREE.Mesh}>();
  function updateHealthBars(){
    for(const [robot,{group,fill}] of healthBars){
      const state=match?.robots.find(r=>r.id===robot.object.name);
      group.visible=!guided&&!!state&&state.hp>0&&robot!==driving&&(mode!=="ai-first"||robot!==observed);
      if(!group.visible||!state)continue;
      group.position.copy(robot.position);group.position.y+=robot.height+.12;group.quaternion.copy(camera.quaternion);
      const ratio=state.hp/state.maxHp;fill.scale.x=ratio;fill.position.x=-.42*(1-ratio);
    }
  }
  const positions=new Map<string,THREE.Vector3>();
  const motionFor=(bot:Robot)=>{let m=motions.get(bot);if(!m){m={speed:0,yaw:bot.object.rotation.y};motions.set(bot,m);}return m;};
  const armorCenters = new Map<Robot,{object:THREE.Object3D;center:THREE.Vector3}[]>();
  const initial = new Map<Robot, { position: THREE.Vector3; yaw: number }>();
  const benchModules=new THREE.Group();scene.add(benchModules);
  const launcherModels=new Map<string,ReturnType<typeof bindLauncherModule>>();
  const syncLaunchers=()=>{for(const r of match?.robots??[])launcherModels.get(r.id)?.update(r.launcher==="test"||r.launcher==="ready");};
  const roster = () => GROUND_ROSTER.map(r=>({id:r.id,team:r.team,heavy:r.kind==="heavy",sentry:r.kind==="sentry",maxHp:r.kind==="heavy"?400:200}));
  const activeRobot = () => match?.robots.find(r=>r.id===driving?.object.name);
  const following=()=>mode==="follow"||mode==="ai-first"?observed:null;
  let mode: ArenaView = "first";
  let look = { yaw: -.7, pitch: -.08 };
  let paused = false;
  let lastTime: number | null = null;
  let lastStatus = "";
  const keys = new Set<string>();
  const pendingInput:{tick:number;apply:()=>void}[]=[];
  function timedInput(apply:()=>void,at=performance.now()){
    if(driving&&match?.phase==="running"&&!paused&&!experiment?.running&&!document.hidden){
      const tick=Math.max(pendingInput.at(-1)?.tick??0,simClock.inputTick(at));
      pendingInput.push({tick,apply});
    }else{
      if(!driving)advanceExplorer(performance.now());
      else if(match?.phase==="ready")advancePreparation(performance.now());
      apply();
    }
  }
  let moveOwner:number|null=null,touchMove=ZERO_MOVE;
  const touchActions=new Map<number,string>();
  function move(id:number,vector:MoveVector|null,begin=false,at=performance.now()){
    if(guided&&!basicInput()&&!driving&&vector)return false;
    if(vector===null){if(moveOwner===id){moveOwner=null;timedInput(()=>{touchMove=ZERO_MOVE;},at);invalidate();}return false;}
    if(!ready||paused||countdownEnd||document.hidden||experiment?.running||(!isPlaying(mode)&&mode!=="third"))return false;
    if(begin&&moveOwner===null)moveOwner=id;
    if(moveOwner!==id)return false;
    const next=boundedMove(vector.f,vector.r);timedInput(()=>{touchMove=next;},at);invalidate();return true;
  }
  function touchAction(id:number,key:string,pressed:boolean,at=performance.now()){
    if(guided&&!basicInput()&&!driving&&pressed)return;
    if(!pressed){timedInput(()=>touchActions.delete(id),at);invalidate();return;}
    if(ready&&!paused&&!countdownEnd&&!document.hidden&&!experiment?.running&&(mode==="third"&&["Space","ShiftLeft","ControlLeft"].includes(key)||isPlaying(mode)&&key==="ShiftLeft"&&(!driving||!!manualRobot()&&!!activeRobot()?.hp))){
      timedInput(()=>touchActions.set(id,key),at);invalidate();
    }
  }
  const boosted=()=>keys.has("ShiftLeft")||keys.has("ShiftRight")||[...touchActions.values()].includes("ShiftLeft");
  const triggers = new Set<string>();
  let shotRequested=false;
  const clock = new THREE.Vector3(), forward = new THREE.Vector3(), eye = new THREE.Vector3();
  const abort = new AbortController();

  const manualRobot=()=>activeRobot()?.sentryControl==="auto"?null:driving;
  const nearby = () => ready && !driving && isPlaying(mode) ? nearestDriveable(explorer, robots) : null;
  const eventFeed=createEventFeed(),director=createDirector(),audio=createMatchAudio(camera);
  audio.setVolume(settings.volume);audio.setEnabled(!settings.muted);
  function applySettings(value:ArenaSettings){
    if(value.quality===settings.quality&&value.muted===settings.muted&&value.volume===settings.volume&&value.sensitivity===settings.sensitivity&&value.invertY===settings.invertY)return;
    const changed=value.quality!==settings.quality;settings=value;if(changed){
      scene.remove(landscape.lake);
      disposeObjects(landscape.lake);
      landscape = createLake(settings.quality,compact);
      scene.add(landscape.lake);
      qualityCalibration.reset();renderer.setPixelRatio(nativeRatio=pixelRatio());}audio.setVolume(value.volume);audio.setEnabled(!value.muted);publish();invalidate();
  }
  const turnWithSettings=(dx:number,dy:number)=>turnView(look,dx*settings.sensitivity,dy*settings.sensitivity*(settings.invertY?-1:1));
  let countdownCue=0;
  const audioPerspective=() => activeRobot()?.team??(mode==="ai-first"?groundIdentity(observed?.object.name??"")?.team:undefined)??radarPerspective;
  const worldCenter=(node:THREE.Object3D|undefined)=>node?new THREE.Box3().setFromObject(node,true).getCenter(new THREE.Vector3()):undefined;
  function soundEvent(event:MatchEvent){
    if(!audioVisible(event.visibility,audioPerspective()))return;
    const cue=eventCue(event);if(!cue)return;
    const perspective=audioPerspective();
    let position: {x:number;y:number;z:number}|undefined;
    switch(event.type){
      case "dart-launch":position=dartVisual?.soundPosition(event.team);break;
      case "dart-hit":position=dartVisual?.soundPosition(event.location,event.mode);break;
      case "outpost-destroyed":case "outpost-rebuilt":position=worldCenter(mechanism?.parts.getObjectByName(event.location+"-outpost-assembly"));break;
      case "cover-opening":case "cover-open":position=worldCenter(mechanism?.parts.getObjectByName(event.location+"-base-assembly"));break;
      case "rune-start":case "rune-success":position=worldCenter(mechanism?.banks[event.team==="red"?0:1]);break;
      case "assembly-step-complete":case "assembly-end":position=worldCenter(coreGeometry?.cores[(event.core??event.team)==="red"?0:1]?.object);break;
      default:position="team" in event&&perspective!=="all"&&event.team!==perspective?undefined:"position" in event?event.position:"robot" in event?positions.get(event.robot):undefined;
    }
    audio.play(cue,position);
  }
  let impactFeedback:{kind:"damage"|"contact";serial:number;at:number;robot:string}|null=null,impactSerial=0;
  function projectileImpact(hit:THREE.Intersection,target:ReturnType<typeof arenaHitTarget>,damage:number,shooter:Match["robots"][number],shielded:boolean){
    // A virtual bot learns only from its own resolved contacts with a
    // previously perceived target, never from the target's immunity timer.
    if(match&&target?.type==="robot"&&shooter.hp>0&&(shielded||damage>0)){
      const bot=fieldRobots.find(r=>r.object.name===shooter.id);
      if(bot&&bot!==manualRobot()){
        const cadence=combatCadence.get(bot),intent=shotIntents.get(bot);
        if(cadence&&shielded&&intent?.combat?.target===target.id){
          (cadence.shieldContacts??=new Map()).set(target.id,match.elapsed+2.4);
          shotIntents.delete(bot);
        }else if(damage>0)cadence?.shieldContacts?.delete(target.id);
      }
    }
    if(basic&&guided&&target?.type==="robot"&&target.id===basic.blue.object.name&&shooter.id===basic.red.object.name&&damage>0&&(driving===basic.red||basic.resource&&!basic.manual)&&(!basic.manual||lesson.topic!=="basic-practice"||lesson.step===3&&basic.red.position.distanceTo(basic.goal)<.85))basic.hit+=damage;
    if(experiment?.running){experiment.telemetry?.impact(shooter.id,damage,shielded);return;}
    if(shielded&&target?.type==="robot")robotFeedback?.shieldContact(target.id,hit.point,match!.elapsed);
    if(manualRobot()&&activeRobot()?.id===shooter.id&&match?.phase==="running")
      impactFeedback={kind:damage>0?"damage":"contact",serial:++impactSerial,at:match.elapsed,robot:shooter.id};
    const perspective=audioPerspective(),team=target?.type==="robot"?groundIdentity(target.id)?.team:target?.team;
    if(perspective!=="all"&&team!==perspective)return;
    audio.play(shielded?"shield":damage>0?"hit":"contact",hit.point);
  }
  let countdownEnd=0,countdownPausedAt=0,flightSpeed=6,flyBounds:THREE.Box3|null=null;
  const lesson:TeachingStatus={topic:"field",step:0,done:false};
  const lessonRobot=GROUND_ROSTER.find(r=>r.team==="red"&&r.kind==="infantry")!.id;
  let guided=false,territoryCompleted=false;
  let controlPanel:"settings"|"actions"|"robots"|"teaching"|null=null,showRadar=false;
  let currentCommands:WorldCommand[]=[];
  const inControl=()=>atControl()&&!experiment?.running&&!guided&&!driving&&mode==="first"&&match?.phase==="ready"&&!countdownEnd;
  let worldControls:ReturnType<typeof createWorldControls>|null=null;
  let ordinarySeed=seed;
  let matchTerritoryVisuals:ReturnType<typeof createTerritoryMatchVisuals>|null=null;
  let territoryVisuals:ReturnType<typeof createTerritoryTeachingVisuals>|null=null;
  let territoryLesson:{red:Robot;blue:Robot;redStart:THREE.Vector3;blueStart:THREE.Vector3;redGoal:THREE.Vector3;blueGoal:THREE.Vector3;since:number;practiceCaptured:boolean}|null=null;
  let basic:{red:Robot;blue:Robot;start:THREE.Vector3;goal:THREE.Vector3;manual:boolean;since:number;origin:THREE.Vector3;hit:number;path:THREE.Vector3[];aim?:{yaw:number;pitch:number};resource?:{received:number;healed:number;credited:number;history:HeatSample[]}}|null=null;
  let basicVisuals:ReturnType<typeof createBasicTeachingVisuals>|null=null;
  const basicInput=()=>guided&&!!basic;
  const canDirect=()=>!guided&&!!match&&match.phase==="running"&&!driving&&!experiment?.running&&radarPerspective==="all";
  function stopDirector(){if(!director.enabled)return;director.stop();controls.enabled=!paused&&mode!=="first"&&mode!=="third"&&mode!=="ai-first"&&mode!=="detail";}
  function enableDirector(){if(!canDirect())return;director.start(match!.elapsed);setView("all",true);}
  function cancelStart(){if(!countdownEnd)return;countdownEnd=0;countdownPausedAt=0;countdownCue=0;audio.stop();clearInput();if(guided&&lesson.topic==="intro-flow"){lesson.step=-1;pause(true);}publish();invalidate();}
  function showShot(shot:Shot){
    if(shot.kind==="all"){setView("all",true);return;}
    if(shot.kind==="follow"||shot.kind==="ai-first"){
      const robot=fieldRobots.find(r=>r.object.name===shot.robot);if(!robot)return;
      if(mode==="ai-first"&&observed!==robot)audio.stop();observed=robot;setView(shot.kind,true);return;
    }
    if(shot.kind!=="detail")return;
    const team=shot.team,object=shot.object;
    const node=object==="dart"?dartVisual?.group.getObjectByName(team+"-dart-station-visual"):object==="core"?coreGeometry?.cores[team==="red"?0:1]?.object:object==="rune"?mechanism?.banks[team==="red"?0:1]:mechanism?.parts.getObjectByName(team+"-"+object+"-assembly");
    if(!node){setView("all",true);return;}
    const bounds=new THREE.Box3().setFromObject(node,true),target=bounds.getCenter(new THREE.Vector3()),size=bounds.getSize(new THREE.Vector3());
    setView("detail",true);
    controls.target.copy(target);camera.position.copy(target).add(new THREE.Vector3(team==="red"?-1:1,.9,1).normalize().multiplyScalar(Math.max(4,size.length()*1.4)));
    const delta=target.clone().sub(camera.position),distance=delta.length();
    const hit=traceArenaShot(observerRay,shotRoots(),camera.position,delta.normalize(),distance,shotIndex());
    // Keep an elevated establishing shot if the detail ray is occluded.
    let onTarget=false;for(let n=hit?.object;n;n=n.parent??undefined)if(n===node)onTarget=true;
    if(hit&&!onTarget&&hit.distance<distance-.3){camera.position.copy(target).add(new THREE.Vector3(0,Math.max(4,size.y+3),.5));}
    camera.lookAt(target);camera.updateMatrixWorld(true);publish();invalidate();
  }
  function recordEvent(event:MatchEvent){
    if(traceEnabled)qaEvents.push(event);
    if(basic?.resource&&match&&"robot" in event&&event.robot===basic.red.object.name){
      if(event.type==="heal"&&event.status==="completed"&&event.source==="supply"&&(!basic.manual||lesson.topic!=="resource-practice"||basic.hit>0))basic.resource.healed+=event.amount??0;
      if(event.type==="ammo"&&event.status==="completed"&&(!basic.manual||lesson.topic!=="resource-practice"||basic.hit>0))basic.resource.credited+=event.amount??0;
    }
    if(experiment?.running){experiment.telemetry?.event(event);return;}
    eventFeed.add(event,performance.now());robotFeedback?.event(event);director.event(event);soundEvent(event);
  }
  function recordDamage(event:DamageEvent){
    if(traceEnabled)qaDamage.push(event);
    if(basic?.resource&&event.target.type==="robot"&&event.target.id===basic.red.object.name)basic.resource.received+=event.amount;
    if(experiment?.running)experiment.telemetry?.damage(event);
    robotFeedback?.damage(event);if(!experiment?.running)director.damage(event);
    const target=event.target;
    if(target.type==="robot"&&target.id===activeRobot()?.id&&activeRobot()?.hp===0)clearInput();
  }
  function damageFor(key:string){
    if(match?.phase!=="running")return 0;
    return robotFeedback?.amountFor(key,match.elapsed)??0;
  }
  function mapTracks(team:"all"|Team,operator=false):MapTrack[]{
    if(!match)return [];
    if(operator&&team!=="all"&&match.sides[team].blindUntil>match.elapsed)return [];
    return match.robots.flatMap(r=>{
      const p=positions.get(r.id);if(!p)return [];
      const observed=team==="all"?{point:p,localized:true,progress:0,reportedAt:match!.elapsed}:radarPosition(match!.radar,team,r,p);
      if(!observed)return [];
      return [{id:r.id,number:groundIdentity(r.id)!.number,team:r.team,x:Math.round(observed.point.x*100)/100,z:Math.round(observed.point.z*100)/100,progress:Math.floor(observed.progress),localized:observed.localized,stale:!observed.localized&&match!.elapsed-(observed.reportedAt??0)>.5}];
    });
  }
  function teachingMetrics(){
    if(basic&&match){
      const b=basic,blue=match.robots.find(r=>r.id===b.blue.object.name)!;
      const direction=new THREE.Vector3();readRobotSight(b.red.object,new THREE.Vector3(),direction);
      const cameraDir=camera.getWorldDirection(new THREE.Vector3());
      const deg=(angle:number)=>Math.round(angle*180/Math.PI);
      const resource=b.resource;
      const r=match.robots.find(r=>r.id===(driving??following()??b.red).object.name)!;
      const resources:ResourceObservation|undefined=resource?{cooling:r.cooling,cap:infantryCap(match,r.team),logistics:logistics(match,r.team),supply:activeZone(match,r,`${r.team}-supply`),contact:zonesAtPosition(b.red.position).includes("red-supply"),received:resource.received,healed:resource.healed,credited:resource.credited,shotDamage:b.hit,history:resource.history.slice(),...(lesson.topic==="resource-performance"?{profiles:match.robots.filter(r=>r.team==="red"&&!!r.performance).map(r=>({id:r.id,hp:r.maxHp,power:chassisStatus(match!,r).limit,heat:r.heatLimit,cooling:r.cooling,performance:r.performance}))}:{})}:undefined;
      return {resources,basic:{manual:b.manual,hit:b.hit,targetHp:blue.hp,targetMaxHp:blue.maxHp,distance:Math.round(b.red.position.distanceTo(b.start)*100)/100,bodyYaw:deg(b.red.object.rotation.y),weaponYaw:deg(Math.atan2(-direction.x,-direction.z)),weaponPitch:deg(Math.asin(direction.y)),cameraYaw:deg(Math.atan2(-cameraDir.x,-cameraDir.z)),input:[...keys,...touchActions.values(),...(touchMove.f||touchMove.r?["摇杆"]:[]),...(triggers.size?["发射"]:[])]}};
    }
    if(!territoryLesson||!match)return {};
    const g=territoryLesson,r=match.robots.find(r=>r.id===g.red.object.name)!,b=match.robots.find(r=>r.id===g.blue.object.name)!;
    return {contact:zonesAtPosition(g.red.position).includes("blue-central"),centralDefense:activeZone(match,r,"blue-central")&&robotDefense(match,r,false)<=.75,blueHp:b.hp,blueMaxHp:b.maxHp};
  }
  function publish() {
    const focus=driving??following();
    const vehicle = match?.robots.find(r=>r.id===focus?.object.name);
    const identity=vehicle&&groundIdentity(vehicle.id);
    const side = vehicle&&match?.sides[vehicle.team];
    const perspective=activeRobot()?.team??(mode==="ai-first"?vehicle?.team:undefined)??radarPerspective;
    const teamStatus=(team:Team):SideStatus=>{
      const side=match!.sides[team],detailed=perspective==="all"||perspective===team;
      return {base:side.base,baseMaxHp:BASE_MAX_HP,outpost:side.outpost,outpostMaxHp:OUTPOST_MAX_HP,baseDamage:damageFor(team+"-base"),outpostDamage:damageFor(team+"-outpost"),coins:detailed?side.coins:null,technology:detailed?technologyLevel(match!,team):null,
        robots:match!.robots.filter(r=>r.team===team).map(r=>{
          const publicHealth={id:r.id,number:groundIdentity(r.id)!.number,kind:groundIdentity(r.id)!.kind,hp:r.hp,maxHp:r.maxHp};
          if(!detailed)return publicHealth;
          const revival=revivalStatus(match!,r);
          return {...publicHealth,detail:{level:robotLevel(r,match!),powerOff:r.hp===0&&!canDriveRobot(match!,r)||r.powerLockUntil>match!.elapsed,launcherLocked:r.hp===0||!!r.thermalLock||revival.weak||r.heavy&&r.launcher!=="ready"&&r.launcher!=="test",revival:revival.dead?Math.floor(revival.progress*100):null,weak:revival.weak,immune:revival.immune,damage:damageFor(r.id)}};
        }),outpostOwner:side.outpostOwner,control:Math.floor(side.controlTicks/10),
        outpostArea:territoryStatus(match!,team,"outpost"),baseArea:territoryStatus(match!,team,"base")};
    };
    const offer=match&&vehicle?ammoOffer(match,vehicle,true):null;
    const rune=match&&vehicle?runeStatus(match,vehicle.team):null;
    const power=match&&vehicle?chassisStatus(match,vehicle):null;
    const stance=match&&vehicle?sentryStatus(match,vehicle):null;
    const radarSide=(team:Team)=>({encryptionLevel:match!.radar[team].encryptionLevel,opportunities:radarOpportunities(match!.radar[team]),doubleUntil:Math.max(0,Math.ceil(match!.radar[team].doubleUntil-match!.elapsed))});
    const events=eventFeed.view(perspective,performance.now());

    const status: ArenaStatus = {paused,panel:controlPanel,radarVisible:showRadar,atControl:inControl(),...(guided?{teaching:{...lesson,captured:territoryLesson?.practiceCaptured,...teachingMetrics()}}:{}),impact:impactFeedback&&match?.phase==="running"&&manualRobot()&&activeRobot()?.id===impactFeedback.robot&&match.elapsed-impactFeedback.at<.22?{kind:impactFeedback.kind,serial:impactFeedback.serial}:undefined,sound:audio.enabled,director:director.enabled,canDirect:canDirect(),countdown:countdownEnd?Math.max(1,Math.ceil((countdownEnd-(countdownPausedAt||performance.now()))/1000)):undefined,flightSpeed:mode==="third"?flightSpeed:undefined,events,air:air?.view(perspective),experiment:experiment?{running:experiment.running,completed:experiment.results.length,total:experiment.config.pairs*2,elapsed:match?.elapsed??0,results:experiment.results.slice()}:undefined,radarMap:match&&mapImage?{image:mapImage,perspective,tracks:mapTracks(perspective,perspective!=="all"),summary:perspective==="all"?{red:radarSide("red"),blue:radarSide("blue")}:{[perspective]:radarSide(perspective)}}:undefined,view: mode,selected:observed?.object.name??null,focus:vehicle&&identity?{id:identity.id,number:identity.number,kind:identity.kind,team:identity.team,manual:manualRobot()===focus,sight:!!focus?.object.getObjectByName("weapon-muzzle"),demand:vehicle.powerDemand*(power?.limit??0),spin:!!focus&&canSpinChassis(match!,vehicle)&&!!motions.get(focus)?.spin,canSpin:!!focus&&manualRobot()===focus&&canSpinChassis(match!,vehicle),canTakeControl:!driving&&!experiment?.running&&match?.phase!=="finished"&&vehicle.hp>0&&vehicle.sentryControl!=="auto"}:undefined, robot: driving?.name ?? null, nearby: nearby()?.name ?? null,
      match: match ? {phase:match.phase,seconds:Math.ceil(420-match.elapsed),winner:match.winner,sides:{red:teamStatus("red"),blue:teamStatus("blue")},
        coins:side?.coins??0,ammo:vehicle?.ammo??0,reserve:vehicle?reserveAmmo(match,vehicle):0,power:power?{...power,buffer:Math.ceil(power.buffer),locked:Math.ceil(power.locked)}:null,stance,performance:vehicle?.performance??null,hp:vehicle?.hp??0,buff:Math.ceil(rune?.buff??0),rune:rune&&vehicle&&!vehicle.heavy?{...rune,buff:Math.ceil(rune.buff)}:null,
        canBuy:!!driving&&!!vehicle&&canPurchaseAmmo(match,vehicle,true),canFire:!!vehicle&&!!manualRobot()&&canFire(match,vehicle),
        heat:Math.ceil(vehicle?.heat??0),heatLimit:vehicle?.heatLimit??0,thermalLock:vehicle?.thermalLock??false,
        pendingAmmo:vehicle?.pendingAmmoAt!=null?Math.max(0,Math.ceil(vehicle.pendingAmmoAt-match.elapsed)):0,
        pendingHeal:vehicle?.pendingHealAt!=null?Math.max(0,Math.ceil(vehicle.pendingHealAt-match.elapsed)):0,
        healCost:remoteHealthCost(match)+(vehicle?sentryCommandCost(vehicle):0),canHeal:!!driving&&!!vehicle&&canPurchaseHealth(match,vehicle,true),maxHp:vehicle?.maxHp??0,level:vehicle?robotLevel(vehicle,match):1,xp:vehicle&&!vehicle.heavy&&!vehicle.sentry?vehicle.xp:null,ammoCount:offer?.count??100,ammoCost:offer?.cost??150,revival:vehicle?revivalStatus(match,vehicle,true):null,launcher:vehicle?.heavy?launcherStatus(match,vehicle,focus?.position):null,energy:vehicle?.heavy&&focus?energyStatus(match,vehicle,focus.position):null,technology:vehicle&&focus?assemblyStatus(match,vehicle,focus.position):null,dart:vehicle?dartStatus(match,vehicle.team):null,armor:vehicle?armorStatus(match,vehicle.team):null,terrain:vehicle?terrainStatus(match,vehicle):null} : undefined };
    if(traceEnabled&&territoryLesson&&match){
      const g=territoryLesson;
      const describe=(bot:Robot)=>({p:bot.position.toArray(),zones:zonesAtPosition(bot.position),yaw:bot.object.rotation.y,hp:match!.robots.find(r=>r.id===bot.object.name)?.hp,goal:botPaths.get(bot)?.goal.toArray(),speed:motions.get(bot)?.speed});
      canvas.dataset.territoryTrace=JSON.stringify({elapsed:match.elapsed,debt:simClock.debt,step:lesson.step,error:lesson.error,red:describe(g.red),blue:describe(g.blue),redGoal:g.redGoal.toArray(),redStart:g.redStart.toArray(),look,touchMove,moveOwner,paused,keys:[...keys],pendingInput:pendingInput.map(i=>i.tick),lastKey:qaLastKey,power:match.robots.find(r=>r.id===g.red.object.name)?.powerBuffer});
    }
    if(traceEnabled&&basic)canvas.dataset.basicTrace=JSON.stringify({resources:basic.resource?{...teachingMetrics().resources,robot:match?.robots.find(r=>r.id===basic?.red.object.name),enemy:match?.robots.find(r=>r.id===basic?.blue.object.name),coins:match?.sides.red.coins}:undefined,red:basic.red.position.toArray(),blue:basic.blue.position.toArray(),start:basic.start.toArray(),goal:basic.goal.toArray(),look,camera:camera.position.toArray(),explorer:explorer.toArray(),step:lesson.step,manual:basic.manual,hit:basic.hit,selected:observed?.object.name,driving:driving?.object.name,keys:[...keys],touchMove,pendingInput:pendingInput.map(i=>i.tick),lastKey:qaLastKey,speed:motions.get(basic.red)?.speed??0,elapsed:match?.elapsed,view:mode});
    if(traceEnabled)canvas.dataset.simTrace=JSON.stringify({elapsed:match?.elapsed,phase:match?.phase,winner:match?.winner,debt:simClock.debt,batches:qaBatches,frames:qaFrames,frameMs:qaFrameMs,paused,hidden:document.hidden,queued:simulationTimer!==undefined,experiment:!!experiment?.running});
    currentCommands=screenCommands(status);
    status.controls=currentCommands.map(({run:_,...command})=>command);
    const signature = JSON.stringify({...status,experiment:status.experiment?{...status.experiment,results:undefined}:undefined});
    if (signature !== lastStatus) { lastStatus = signature; onStatus(status); }
    return status;
  }

  function requestFrame(){
    if(!disposed&&!frame)frame=requestAnimationFrame(render);
  }
  function invalidate(){
    // Live rendering follows RAF. Only the simulation timer may resume it after a backlog.
    if(match?.phase==="running"&&!paused&&!experiment?.running)return;
    requestFrame();
  }

  const armorLit=new Map<Robot,boolean>();
  function syncArmorLights() {
    for (const robot of robots){const state=match?.robots.find(r=>r.id===robot.object.name);
      const lit=!state||state.hp>0;
      if(armorLit.get(robot)!==lit){armorLit.set(robot,lit);setArmorLight(robot.object,lit);}
    }
  }

  function syncCamera() {
    if (!ready || !terrain || !isPlaying(mode)) return;
    const target = driving?.position ?? explorer;
    lookDirection(look, forward);
    eye.copy(target).y += 1.6;
    camera.up.set(0, 1, 0);
    if (driving) readRobotView(driving.object,eye,forward);
    camera.position.copy(eye);
    camera.lookAt(clock.copy(eye).add(forward));
  }

  function allowedObservation(robot:Robot){
    const perspective=mode==="ai-first"?groundIdentity(observed?.object.name??"")?.team??radarPerspective:radarPerspective;
    return !driving&&(perspective==="all"||robot.object.userData.team===perspective);
  }
  function focusPoint(robot:Robot){return robot.position.clone().add(new THREE.Vector3(0,robot.height*.7,0));}
  function observe(id:string){
    if(!ready||driving||experiment?.running||guided&&!basicInput())return;
    const robot=fieldRobots.find(r=>r.object.name===id);
    if(!robot||!allowedObservation(robot))return;
    stopDirector();if(observed===robot&&mode==="follow"){publish();return;}
    observed=robot;
    if(basic?.manual&&lesson.topic==="basic-practice"&&lesson.step<2)lesson.step=robot===basic.red?1:0;
    setView("follow");
  }
  function takeControl(){
    if(guided&&!basicInput()&&(lesson.step!==10||observed!==territoryLesson?.red||lesson.done||lesson.error))return;
    if(!ready||!match||countdownEnd||!observed||!allowedObservation(observed)||experiment?.running||match.phase==="finished")return;
    const robot=observed;
    const state=match.robots.find(r=>r.id===robot.object.name);
    if(!state?.hp||state.sentryControl==="auto")return;
    stopDirector();audio.stop();driving=robot;clearInput();botPaths.delete(robot);shotIntents.delete(robot);combatCadence.delete(robot);motions.delete(robot);
    look={yaw:robot.object.rotation.y+(robot.object.getObjectByName("gimbal")?.rotation.y??0),pitch:robot.object.getObjectByName("weapon-pitch")?.rotation.x??0};
    setView("first");
    if(basicInput()&&basic?.manual&&lesson.topic==="basic-practice"&&driving===basic.red&&lesson.step===1)lesson.step=2;
    if(guided&&territoryLesson){territoryLesson.since=match.elapsed;pause(false);publish();}
  }
  function syncObserver(time:number){
    const robot=following();if(!robot)return;
    if(mode==="ai-first"){
      readRobotView(robot.object,eye,forward);camera.position.copy(eye);camera.up.set(0,1,0);camera.lookAt(clock.copy(eye).add(forward));camera.updateMatrixWorld(true);
      return;
    }
    const dt=followTime===null?0:Math.min(.1,(time-followTime)/1000);followTime=time;
    translatedOrbit(camera,controls.target,focusPoint(robot),reducedMotion.matches?1:1-Math.exp(-dt*11));
    controls.update();
    // Keep the intended orbit separate from the actual obstructed camera.
    // Restoring it before each update prevents zoom from collapsing at walls.
    followDesired.copy(camera.position);
    const delta=followDesired.clone().sub(controls.target),distance=delta.length();
    if(distance>.15){
      const hit=traceArenaShot(observerRay,shotRoots(),controls.target,delta.divideScalar(distance),distance,shotIndex(),robot.object);
      if(hit&&hit.distance<distance){camera.position.copy(controls.target).addScaledVector(delta,Math.max(.12,hit.distance-.12));camera.lookAt(controls.target);}
    }
  }

  function simulate(tick:number){
    if(!match||!mechanism||match.phase!=="running")return false;
    while(pendingInput.length&&pendingInput[0].tick<=tick)pendingInput.shift()!.apply();
    const before=match.elapsed,oldRune=match.pose.runeAngle,oldOutpost={...match.pose.outpostAngle};
    const dt=tick*SIM_STEP_MS/1000-before;
    if(driving&&isPlaying(mode)&&!paused){
      const h=Number(keys.has("ArrowRight"))-Number(keys.has("ArrowLeft")),v=Number(keys.has("ArrowDown"))-Number(keys.has("ArrowUp"));
      if(h||v)look=turnWithSettings(h*dt*520,v*dt*520);
    }
    advanceMotion(dt);
    updateMatch(match,dt,positions,tick%8===0?()=>{syncMechanisms();return sampleRadar();}:undefined);
    if(tick%8!==0)syncMechanisms();
    air?.advance(match.elapsed,dt,airClear);
    projectiles.advance(match,dt,projectiles.activeCount?shotRoots():[],shotIndex,robotFeedback?.contact,projectileImpact);
    if(experiment?.running)experiment.telemetry?.observe(match);
    if(match.phase!=="running"){if(guided&&lesson.topic==="intro-outcome"&&match.phase==="finished"){lesson.finished=true;pause(true);}air?.finish();shotIntents.clear();combatCadence.clear();motions.clear();projectiles.clear();triggers.clear();return false;}
    if(!guided)for(const team of ["red","blue"] as const)if(activeRobot()?.team!==team){
      if(radarOpportunities(match.radar[team])&&match.robots.some(r=>radarVulnerability(match!.radar,team,r,match!.elapsed)>0))activateRadarDouble(match.radar,team,match.elapsed);
      if(armorStatus(match,team).canFortify&&match.sides[team==="red"?"blue":"red"].armor.hits.length)fortifyArmor(match,team,recommendedArmorCenter(match,team));
      const d=match.sides[team].dart,status=dartStatus(match,team);
      if(!status.canOpen&&!status.canFire&&!(status.canSelect&&status.phase==="open"&&d.mode==="outpost"))continue;
      const enemy=match.sides[team==="red"?"blue":"red"];
      const plan=aiDartPlan(seed,team,Math.max(0,d.used-(status.canOpen?0:1)),strategies[team],enemy.outpost>0&&enemy.outpostOwner!==team);
      if(status.canOpen&&match.elapsed>=(d.used===0?30:240)+plan.openDelay){selectDart(match,team,plan.mode);openDart(match,team);}
      if(status.canSelect&&status.phase==="open"&&d.mode==="outpost")selectDart(match,team,plan.baseMode);
      if(status.canFire&&d.shots<d.used*2&&d.openedAt!==null&&match.elapsed>=d.openedAt+7+plan.fireDelay+Math.max(0,d.shots-(d.used-1)*2)*plan.spacing)launchDart(match,team);
    }
    if(!guided&&tick*SIM_STEP_MS>=nextBotTurn){
      nextBotTurn+=120;
      updateBots();
    }
    // One independently staggered perception refresh every other fixed tick.
    // Strategic tasks retain their slower scheduling and cannot pace firing.
    if(guided){if(isIntroTopic(lesson.topic))advanceIntroLesson();else if(basic?.resource)advanceResourceLesson();else if(basic)advanceBasicLesson();else advanceTerritoryLesson();}
    if(tick%2===0)refreshCombat(fieldRobots[combatCursor++%fieldRobots.length],tick);
    // Deterministic round-robin work across pending searches. Each yield
    // is one actual CAD footprint check, never a wall-clock cutoff.
    for(let remaining=PATH_CHECKS_PER_STEP;remaining>0;){
      let worked=false;
      for(const [bot,route] of botPaths){
        if(bot===manualRobot()||!canDriveRobot(match,match.robots.find(r=>r.id===bot.object.name)!)){botPaths.delete(bot);continue;}
        if(!route.search)continue;
        worked=true;remaining--;
        const step=route.search.next();
        if(step.done){route.points=step.value;route.search=undefined;}
        if(!remaining)break;
      }
      if(!worked)break;
    }
    advanceAiming(dt,{rune:(match.pose.runeAngle-oldRune)/dt,red:(match.pose.outpostAngle.red-oldOutpost.red)/dt,blue:(match.pose.outpostAngle.blue-oldOutpost.blue)/dt});
    if(activeRobot()?.hp===0)triggers.clear();
    if(driving&&activeRobot()&&!canDriveRobot(match,activeRobot()!))clearInput();
    if((!guided||basicInput()||lesson.step===10)&&(triggers.size||shotRequested))fire();
    shotRequested=false;
    // Renderer-independent collision transforms, including the gimbal's
    // siblings whose world matrices aimWeapon does not traverse.
    for(const bot of fieldRobots)bot.object.updateMatrixWorld(true);
    syncArmorLights();
    return true;
  }

  // Observer movement follows wall time, including the time between a key
  // transition and the next presented frame. Referee/robot ticks stay separate.
  function advanceExplorer(time:number){
    if(!ready||driving||paused||document.hidden||countdownEnd||experiment?.running||
      !(mode==="third"&&flyBounds||isPlaying(mode)&&terrain)){lastTime=null;return false;}
    const dt=lastTime===null?0:Math.max(0,time-lastTime)/1000;
    lastTime=Math.max(time,lastTime??time);
    const h=Number(keys.has("ArrowRight"))-Number(keys.has("ArrowLeft")),v=Number(keys.has("ArrowDown"))-Number(keys.has("ArrowUp"));
    if(h||v)look=turnWithSettings(h*dt*520,v*dt*520);
    if(mode==="third"&&flyBounds){
      const moving=flightStep(camera.position,look,touchActions.size?new Set([...keys,...touchActions.values()]):keys,flightSpeed,dt,flyBounds,touchMove);
      camera.lookAt(clock.copy(camera.position).add(lookDirection(look,forward)));
      return moving||!!h||!!v;
    }
    const {f,r}=movementIntent(keys,touchMove);
    if(terrain&&(f||r)){
      const {yaw}=look,speed=boosted()?3.6:2.2,norm=Math.max(1,Math.hypot(f,r));
      const vx=(-Math.sin(yaw)*f+Math.cos(yaw)*r)*speed/norm,vz=(-Math.cos(yaw)*f-Math.sin(yaw)*r)*speed/norm;
      // Preserve the existing maximum collision step, but consume all elapsed
      // time rather than dropping the excess when rendering below 20 FPS.
      for(let remaining=dt;remaining>1e-8;remaining-=.05){
        const step=Math.min(.05,remaining),dx=vx*step,dz=vz*step;
        if(atControl()){
          explorer.x=THREE.MathUtils.clamp(explorer.x+dx,-3.25,3.25);
          explorer.z=THREE.MathUtils.clamp(explorer.z+dz,controlZ+.8,controlZ+3.55);
        }else moveOnArena(terrain,explorer,dx,dz,PLAYER_RADIUS,.34,
          robots.filter(robot=>Math.abs(robot.position.y-explorer.y)<1.15));
      }
    }
    return !!(f||r||h||v);
  }

  // Pre-match motion consumes wall time in bounded kinematic steps.
  // The running referee and robot input queue remain on their fixed clock.
  function advancePreparation(time:number){
    if(!ready||!driving||!terrain||!isPlaying(mode)||match?.phase!=="ready"||paused||document.hidden||countdownEnd||experiment?.running){lastTime=null;return false;}
    const dt=lastTime===null?0:Math.max(0,time-lastTime)/1000;
    lastTime=Math.max(time,lastTime??time);
    const h=Number(keys.has("ArrowRight"))-Number(keys.has("ArrowLeft")),v=Number(keys.has("ArrowDown"))-Number(keys.has("ArrowUp"));
    for(let remaining=dt;remaining>1e-8;remaining-=.05){
      const step=Math.min(.05,remaining);
      if(h||v)look=turnWithSettings(h*step*520,v*step*520);
      advanceMotion(step);advanceAiming(step);
    }
    const {f,r}=movementIntent(keys,touchMove);
    return !!(f||r||h||v||aimingManual());
  }

  function render(time: number) {
    frame = 0;
    if (disposed) return;
    const frameStart=performance.now();
    const ratio=pixelRatio();if(ratio!==nativeRatio){qualityCalibration.reset();renderer.setPixelRatio(nativeRatio=ratio);}
    if(countdownEnd&&!paused){
      if(document.hidden)cancelStart();
      else if(time>=countdownEnd){countdownEnd=0;beginMatch();time=performance.now();}
      else{const remaining=Math.ceil((countdownEnd-time)/1000);if(remaining!==countdownCue){countdownCue=remaining;audio.play("countdown");}invalidate();}
    }
    if(director.enabled&&!paused){
      if(!canDirect())stopDirector();
      else{const shot=director.choose(match!);if(shot)showShot(shot);}
    }
    if(ready&&!driving&&(mode==="third"||isPlaying(mode))){
      if(advanceExplorer(time))invalidate();else lastTime=null;
      if(isPlaying(mode))syncCamera();
    }else if (ready && terrain && isPlaying(mode)) {
      if(match?.phase==="ready"&&advancePreparation(time))invalidate();else lastTime=null;
      syncCamera();
    } else if(following())syncObserver(time);
    else if (controls.enabled) controls.update();
    publish();
    const hidden=mode==="first"?driving:mode==="ai-first"?observed:null;
    // Contact decals follow authoritative poses, not the camera.
    const shadowStep=settings.quality==="low"?2:1;
    const shadowPose=Math.floor(simClock.tick/shadowStep);
    if(match?.phase!=="running"||paused||shadowTick!==shadowPose){
      contactShadows?.update();shadowTick=shadowPose;
    }
    if(hidden)hidden.object.visible=false;
    armorGlow?.update();updateHealthBars();
    if(guided&&match&&territoryLesson&&territoryVisuals&&!isIntroTopic(lesson.topic)&&!isBasicTopic(lesson.topic)&&!isResourceTopic(lesson.topic))territoryVisuals.update(match,camera,viewportHeight,driving?.object,{target:territoryLesson.practiceCaptured?territoryLesson.redStart:territoryLesson.redGoal,practice:lesson.step===10,done:lesson.done},lesson.topic);
    if(basic&&basicVisuals){
      const b=basic,showDirections=lesson.topic==="basic-drive"||lesson.topic==="basic-aim";
            const supply=lesson.topic==="resource-supply"||lesson.topic==="resource-revive"||lesson.topic==="resource-ammo"||lesson.topic==="resource-practice";
      basicVisuals.update(b.red.object,b.goal,b.path,showDirections&&!driving,(lesson.topic==="basic-practice"&&b.manual&&lesson.step>=2&&lesson.step<4)||supply,lesson.topic==="basic-views"&&(mode==="all"||mode==="top"),supply,camera);
    }
    if(match)matchTerritoryVisuals?.update(match,camera,viewportHeight,!guided&&!experiment?.running&&match.phase==="running");
    camera.updateMatrixWorld(true);
    worldControls?.update(camera,inControl()&&!controlPanel,territoryCompleted);
    refreshWorldHover();
    if(match){mechanism?.setOutpostLights(match);dartVisual?.update(match,audioPerspective(),reducedMotion.matches);}
    projectiles.visual(camera,viewportHeight,isPlaying(mode)||mode==="ai-first",reducedMotion.matches);
    if(mode==="follow")followRendered.copy(camera.position);
    let shieldIndex:ShotIndex|undefined;
    const shieldTrace=(from:THREE.Vector3,direction:THREE.Vector3,distance:number)=>{
      if(!map)return;
      if(!shieldIndex){const index=poseShotIndex??prepareShots();shieldIndex={...index,roots:[map,ground],surfaces:index.surfaces.filter(s=>s.root===map||s.root===ground)};}
      return traceArenaShot(observerRay,shieldIndex.roots,from,direction,distance,shieldIndex);
    };
    if(match)robotFeedback?.update(match,camera,activeRobot()?.team??(mode==="ai-first"?groundIdentity(observed?.object.name??"")?.team:undefined)??radarPerspective,reducedMotion.matches,{firstPerson:mode==="first"||mode==="ai-first",shieldTrace});
    if(settings.quality==="auto")qualityCalibration.beginFrame(time,ready&&!paused&&!document.hidden&&match?.phase==="running"&&!experiment?.running,mode);
    landscape.clock.value=time*.001;
    display?.prepare(camera,canvas.height,settings.quality);
    try{renderer.render(scene, camera);}catch(error){if(firstFrameStarted){firstFrameStarted=0;onError("战场渲染失败，请重试");return;}throw error;}finally{display?.restore();qualityCalibration.endFrame();robotFeedback?.restoreMaterials();if(hidden)hidden.object.visible=true;if(mode==="follow"&&following()){camera.position.copy(followDesired);camera.updateMatrixWorld(true);}}
    // Animate the camera, water and feedback at display cadence without
    // consuming any extra referee ticks or competing with catch-up batches.
    if(match?.phase==="running"&&!paused&&!document.hidden&&!experiment?.running&&simClock.debt<SIM_STEP_MS)requestFrame();
    if(traceEnabled){qaFrames++;qaFrameMs=performance.now()-frameStart;canvas.dataset.worldTargets=JSON.stringify(worldControls?.targets()??{});canvas.dataset.worldFrame=JSON.stringify({view:mode,driving:!!driving,panel:controlPanel,guided});canvas.dataset.geometryCount=String(renderer.info.memory.geometries);canvas.dataset.textureCount=String(renderer.info.memory.textures);canvas.dataset.drawCalls=String(renderer.info.render.calls);}
    if(firstFrameStarted){performance.measure("arena:first-frame",{start:firstFrameStarted,end:performance.now()});firstFrameStarted=0;onReady();}

  }

  function setView(next: ArenaView,automatic=false) {
    if (!ready||driving&&next!=="first"||(next==="follow"||next==="ai-first")&&!observed||experiment?.running&&next!=="all"||next==="third"&&radarPerspective!=="all"||next==="detail"&&!automatic) return;
    if(guided&&!basicInput()&&lesson.step<10&&!automatic)return;
    if(!automatic)stopDirector();
    if(mode!==next){clearWorldHover();if(mode==="follow"&&next==="third"){camera.position.copy(followRendered);camera.updateMatrixWorld(true);}clearInput();drag=null;observerPointer=null;}
    if(next!==mode&&(mode==="ai-first"||next==="ai-first"||next==="first"))audio.stop();mode = next;
    if(next==="third"){
      controls.enabled=false;camera.fov=72;camera.getWorldDirection(forward);
      look={yaw:Math.atan2(-forward.x,-forward.z),pitch:Math.asin(THREE.MathUtils.clamp(forward.y,-1,1))};
      if(fieldBounds){flyBounds=flightBounds(fieldBounds);camera.position.clamp(flyBounds.min,flyBounds.max);}
      observed=null;canvas.focus({preventScroll:true});
    }else if(next==="detail"){
      observed=null;controls.enabled=false;camera.fov=48;controls.minDistance=1;controls.maxDistance=160;
    }else if(next==="follow"){
      if(!observed)return;
      if(document.pointerLockElement===canvas)document.exitPointerLock();
      controls.enabled=!paused&&!director.enabled;controls.enablePan=false;camera.fov=48;controls.target.copy(focusPoint(observed));
      camera.position.copy(controls.target).add(followOffset(observed.object));controls.minDistance=1.2;controls.maxDistance=12;followTime=null;controls.update();
    }else if(next==="ai-first"){
      if(document.pointerLockElement===canvas)document.exitPointerLock();controls.enabled=false;camera.fov=72;
    }else if (isPlaying(next)) {
      controls.enabled = false;
      camera.fov = atControl()&&!driving?controlFov():72;
      syncCamera();
      canvas.focus({ preventScroll: true });
    } else {
      if (document.pointerLockElement === canvas) document.exitPointerLock();
      observed=null;controls.enabled = !paused&&!director.enabled&&!experiment?.running;controls.enablePan=true;
      camera.fov = 48;
      if (fieldBounds) {
        controls.target.copy(frameArena(camera, next, fieldBounds));
      }
      controls.minDistance = 2.5;
      controls.maxDistance = 160;
      controls.update();
    }
    camera.updateProjectionMatrix();
    syncArmorLights();
    publish();
    invalidate();
  }

  function beginMatch(){
    if(!match||match.phase!=="ready")return;
    stopSimulation();simClock.reset();startMatch(match);
    // Lessons can begin partway through a match. Keep fixed ticks aligned with
    // elapsed match time before the first step, rather than paying fake catch-up.
    simClock.tick=Math.round(match.elapsed*1000/SIM_STEP_MS);
    resumeSimulation();
    if(canDirect())enableDirector();publish();invalidate();
  }
  function start(){
    if(!match||match.phase!=="ready"||countdownEnd)return;
    if(experiment?.running||guided&&lesson.topic!=="intro-flow"){beginMatch();return;}
    audio.unlock();countdownCue=0;clearInput();if(!driving&&radarPerspective==="all")setView("all");countdownEnd=performance.now()+3000;publish();invalidate();
  }
  function revive(paid:boolean) {
    if(match&&driving){reviveRobot(match,driving.object.name,paid,true);publish();invalidate();}
  }
  function heal() {
    if(match&&driving){purchaseHealth(match,driving.object.name,true);publish();invalidate();}
  }
  function buy() {
    if(match&&driving){purchaseAmmo(match,driving.object.name,true);publish();invalidate();}
  }
  function reset() {
    if(!match||!mechanism||!terrain)return;
    stopSimulation();qaEvents.length=0;qaDamage.length=0;qaBatches=0;controlPanel=null;showRadar=false;poseShotIndex=undefined;
    countdownEnd=0;countdownPausedAt=0;countdownCue=0;audio.stop();stopDirector();match=createMatch(roster(),undefined,undefined,coreGeometry?.energySpawns,coreGeometry?.coreSockets,seed);
    eventFeed.clear();robotFeedback?.clear();taskLog.length=0;match.onDamage=recordDamage;match.onEvent=recordEvent;
    defeatedPush.clear();nextBotTurn=0;botCursor=combatCursor=0;simClock.reset();botPaths.clear();botObserved.clear();motions.clear();shotIntents.clear();combatCadence.clear();syncLaunchers();
    for(const [robot,pose] of initial){
      robot.position.copy(pose.position);robot.object.rotation.y=pose.yaw;
      robot.object.getObjectByName("gimbal")?.rotation.set(0,0,0);
      aimWeapon(robot.object,pose.yaw,0);
      for(const wheel of wheels.get(robot)??[]){
        wheel.rotation.x=0;
        if(wheel.parent?.name.startsWith("steer-"))wheel.parent.rotation.y=0;
      }
    }
    for(const bot of fieldRobots)bot.object.updateMatrixWorld(true);
    projectiles.clear();dartVisual?.clear();air?.reset();
    driving=null;observed=null;observerPointer=null;followTime=null;radarPerspective="all";clearInput();look={yaw:-.7,pitch:-.08};spawnExplorer();
    mechanism.apply(match.pose);mechanism.applyDart(match);mechanism.setRuneLights(runeLights(match,"red"),runeLights(match,"blue"));coreGeometry?.applyTechnology(match);syncArmorLights();setView(experiment?.running?"all":"first");publish();invalidate();
  }
  function spawnExplorer(){
    if(!terrain)return;
    explorer.set(0,controlFloor,controlZ+controlSpawnDistance);look={yaw:0,pitch:-.19};
  }
  function exploreWorld(){
    if(!ready||!match||experiment?.running)return;
    guided=false;
    territoryLesson=null;basic=null;basicVisuals?.visible(false);territoryVisuals?.visible(false);
    if(document.pointerLockElement===canvas)document.exitPointerLock();
    seed=ordinarySeed;pause(false);reset();
  }
  function enterTeaching(topic:TextbookTopic="field",autoplay=false){
    if(!ready||!match||!terrain||experiment?.running)return;
    if(!guided)ordinarySeed=seed;
    if(document.pointerLockElement===canvas)document.exitPointerLock();
    guided=true;
    territoryLesson=null;basic=null;basicVisuals?.visible(false);if(isIntroTopic(topic)||isBasicTopic(topic)||isResourceTopic(topic))territoryVisuals?.visible(false);
    Object.assign(lesson,{topic,step:-1,done:false,finished:false,error:undefined,paused:false});
    seed=706;pause(false);reset();if(isIntroTopic(topic))startIntroLesson();else if(isBasicTopic(topic)||isResourceTopic(topic))startBasicLesson();else startTerritoryLesson();
    if(autoplay&&topic!=="practice"&&topic!=="basic-practice"&&topic!=="resource-practice"&&!lesson.error)resumeLesson();
  }
  function worldAction(action:WorldAction){
    switch(action){
      case "territory":if(document.pointerLockElement===canvas)document.exitPointerLock();controlPanel="teaching";if(guided)pause(true);break;
      case "match":if(!guided&&match?.phase==="ready"){controlPanel=null;start();}break;
      case "pause":pause(true);break;
      case "resume":resumeLesson();break;
      case "replay":if(guided)enterTeaching(lesson.topic,true);else{exploreWorld();start();}break;
      case "explore":exploreWorld();break;
      case "free":if(terrain){controlPanel=null;explorer.set(-.12,terrain.heightAt(-.12,4),4);look={yaw:Math.PI/2,pitch:-.12};setView("first",true);}break;
      case "take":takeControl();break;
      case "robots":case "settings":case "actions":
        // Camera-facing menus need a free cursor to reach every choice.
        if(document.pointerLockElement===canvas)document.exitPointerLock();
        controlPanel=action;break;
      case "close":controlPanel=null;break;
      case "interact":interact(false);break;
      case "exit":onExit();break;
      case "radar":showRadar=!showRadar;break;
      case "view":{
        if(driving||guided&&!basicInput())break;
        const views:ArenaView[]=observed?["follow","ai-first","all","first"]:radarPerspective==="all"?["first","all","third","top","red","blue"]:["first","all",radarPerspective,"top"];
        setView(views[(views.indexOf(mode)+1)%views.length]);break;
      }
    }
    publish();invalidate();
  }
  function resumeLesson(){
    if(guided){
      if(lesson.finished||lesson.done||lesson.error)return;
      if(lesson.step===-1){
        if(basic&&(lesson.topic==="basic-practice"||lesson.topic==="resource-practice")){startBasicPractice();return;}
        lesson.step=0;pause(false);
        if(basic&&match?.phase==="ready"){beginMatch();basic.since=match.elapsed;}
        if(isIntroTopic(lesson.topic)&&match?.phase==="ready"){
          if(lesson.topic==="intro-flow")start();
          else beginMatch();
        }
        publish();invalidate();return;
      }
    }
    const wasPaused=paused;pause(false);
    if(wasPaused&&basic&&!basic.manual){if(basic.resource)resumeResourceDemo();else resumeBasicDemo();}
  }
  function screenCommands(status:ArenaStatus):WorldCommand[]{
    if(!ready||experiment?.running)return [];
    const fixed=(id:WorldAction)=>worldButton(id,worldAction);
    if(controlPanel==="teaching")return [fixed("close")];
    if(controlPanel)return [...worldCommands(status),fixed("close")];
    if(guided&&basic?.resource){
      const result:WorldCommand[]=[];
      const add=(id:string,label:string,run:()=>void)=>result.push({id,label,symbol:"",run});
      if(!lesson.done&&!lesson.error){
        if(!lesson.finished&&(!basic.manual&&lesson.topic!=="resource-practice"||basic.manual&&match?.phase==="running"))result.push(fixed(paused?"resume":"pause"));
        if(!basic.manual)add("basicTry",lesson.topic==="resource-practice"?"开始实践":"亲自操作",startBasicPractice);
        if(basic.manual&&!lesson.finished&&!paused){
          if(driving){
            result.push({...fixed("interact"),label:"退出接管"});
            const relevant=["ammo","heal","revive","paidRevive","chassis","launcher"];
            result.push(...worldCommands(status).filter(c=>relevant.includes(c.id)));
            if(match?.phase==="ready"&&lesson.topic==="resource-performance")add("startResource","开始比赛",beginMatch);
          }else if(observed===basic.red)result.push({...fixed("take"),disabled:!status.focus?.canTakeControl});
          else add("selectResource","观察红方03号",()=>observe(basic!.red.object.name));
        }
      }
      return [...result,fixed("replay")];
    }
    if(guided&&basic){
      const result:WorldCommand[]=[];
      const add=(id:string,label:string,run:()=>void)=>result.push({id,label,symbol:"",run});
      if(!lesson.done&&!lesson.error){
        if(lesson.topic!=="basic-practice"&&!lesson.finished)result.push(fixed(paused?"resume":"pause"));
        if(lesson.topic==="basic-practice"&&basic.manual&&!lesson.finished)result.push(fixed(paused?"resume":"pause"));
        if(!basic.manual)add("basicTry",lesson.topic==="basic-practice"?"开始实践":"亲自操作",startBasicPractice);
        if(basic.manual&&!lesson.finished&&!paused){
          if(driving)result.push({...fixed("interact"),label:"退出接管"});
          else{
            result.push(fixed("robots"));
            if(status.focus)result.push({...fixed("take"),disabled:!status.focus.canTakeControl});
            add("view-first","地面探索",()=>worldAction("free"));
            add("view-all","全局",()=>setView("all"));
            add("view-top","俯视",()=>setView("top"));
            add("view-third","飞行",()=>{radarPerspective="all";setView("third");});
            if(observed){add("view-follow","跟随",()=>setView("follow"));add("view-ai-first","机器人视角",()=>setView("ai-first"));}
            add("returnControl","返回控制区",returnBasicControl);
          }
        }
      }
      result.push(fixed("replay"));return result;
    }
    if(guided){
      const result:WorldCommand[]=[];
      if(!lesson.done&&!lesson.finished&&!lesson.error){
        if(lesson.step===10&&!driving)result.push(fixed("take"));
        else result.push(fixed(paused?"resume":"pause"));
      }
      return [...result,fixed("replay")];
    }
    if(inControl())return worldControls?.accessible(camera,true)?[]:([ "match","territory","robots","free","settings","exit"] as const).map(fixed);
    const result:WorldCommand[]=[];
    if(status.focus&&!driving)result.push({...fixed("take"),disabled:!status.focus.canTakeControl});
    if(driving||status.nearby&&match?.phase==="ready")result.push(fixed("interact"));
    if(match?.phase!=="ready"||countdownEnd){if(match?.phase!=="finished")result.push(fixed(paused?"resume":"pause"));result.push(fixed("replay"),fixed("explore"));}
    else result.push(fixed("match"),fixed("explore"));
    if(!driving)result.push(fixed("view"));
    if(worldCommands(status).length)result.push({...fixed("actions"),label:driving?"机器人操作":"比赛操作"});
    return result;
  }
  // One set of actual controller operations, selected from current referee
  // eligibility. React only renders the current commands.
  function worldCommands(status:ArenaStatus):WorldCommand[]{
    if(guided&&!basicInput()||controlPanel==="teaching")return [];
    const result:WorldCommand[]=[];
    const add=(id:string,label:string,symbol:string,run:()=>void,detail?:string,color?:string)=>result.push({id,label,symbol,run,detail,color});
    if(controlPanel==="robots"){
      const selectTeam=(team:Team)=>{controller.radarView(team);invalidate();};
      for(const team of ["red","blue"] as const)result.push({id:team,label:team==="red"?"红方":"蓝方",symbol:"◆",color:team==="red"?"#ff7777":"#70baff",selected:radarPerspective===team,run:()=>selectTeam(team)});
      for(const robot of fieldRobots){
        const identity=groundIdentity(robot.object.name)!;
        if(identity.team!==radarPerspective)continue;
        const name=identity.kind==="heavy"?"重装":identity.kind==="infantry"?"步兵":"哨兵";
        result.push({id:"robot-"+robot.object.name,symbol:"▣",label:(identity.team==="red"?"红方":"蓝方")+name,detail:status.match?.sides[identity.team].robots.find(r=>r.id===robot.object.name)?.number,color:identity.team==="red"?"#ff7777":"#70baff",run:()=>{controlPanel=null;observe(robot.object.name);}});
      }
      return result;
    }
    if(controlPanel==="settings"){
      const change=(patch:Partial<ArenaSettings>)=>onSettingsChange({...settings,...patch});
      const qualities=["auto","low","medium","high"] as const;
      add("sound","声音开关",settings.muted?"×":"♪",()=>change({muted:!settings.muted}),settings.muted?"关闭":"开启");
      add("quality","画质","◈",()=>change({quality:qualities[(qualities.indexOf(settings.quality)+1)%qualities.length]}),({auto:"自动",low:"低",medium:"中",high:"高"})[settings.quality]);
      add("volume","音量","♪",()=>change({volume:settings.volume>=1?0:Math.min(1,Math.round((settings.volume+.2)*100)/100)}),Math.round(settings.volume*100)+"%");
      add("sensitivity","灵敏度","◉",()=>change({sensitivity:settings.sensitivity>=2?.25:settings.sensitivity+.25}),settings.sensitivity.toFixed(2));
      add("invert","反转视角","↕",()=>change({invertY:!settings.invertY}),settings.invertY?"✓":"×");
      add("default","恢复默认","↻",()=>onSettingsChange({...DEFAULT_ARENA_SETTINGS}));
      return result;
    }
    const m=status.match,r=activeRobot();
    if(!m||!match)return result;
    if(!r){
      if(status.countdown)add("cancelStart","取消开始","×",cancelStart);
      if(status.canDirect||status.director)add("director","自动导播","◉",()=>controller.director(!status.director),status.director?"✓":"×");
      if(status.radarMap&&(m.phase!=="ready"||!!observed)){
        add("radar","雷达地图","⌖",()=>worldAction("radar"),showRadar?"✓":"×");
        if(mode!=="ai-first")add("perspective","切换阵营","◆",()=>controller.radarView(radarPerspective==="all"?"red":radarPerspective==="red"?"blue":"all"),undefined,radarPerspective==="red"?"#ff7777":radarPerspective==="blue"?"#70baff":undefined);
      }
      if(m.phase==="running"&&radarPerspective==="all")for(const a of status.air??[])if(a.powered)add("air-"+a.team,(a.team==="red"?"红方":"蓝方")+"空中停机","⊘",()=>controller.airStop(a.team),undefined,a.team==="red"?"#ff7777":"#70baff");
      return result;
    }
    if(m.phase==="ready"&&!status.countdown){
      if(m.performance){
        const perf=m.performance;
        add("chassis","底盘配置","♥",()=>{const current=activeRobot()?.performance;if(current)controller.performance({...current,chassis:current.chassis==="hp"?"power":"hp"});},perf.chassis==="hp"?"♥":"⚡");
        add("launcher","发射配置","♨",()=>{const current=activeRobot()?.performance;if(current)controller.performance({...current,launcher:current.launcher==="cooling"?"burst":"cooling"});},perf.launcher==="cooling"?"♨":"✦");
      }
      if(m.stance)add("sentry","哨兵控制","✥",()=>controller.sentryControl(m.stance!.control==="auto"?"semi":"auto"),m.stance.control==="auto"?"A":"M");
      return result;
    }
    if(m.phase!=="running")return result;
    if(m.revival?.dead){
      if(m.technology?.canCancel)add("cancelAssembly","取消装配","×",cancel);
      if(m.revival.canConfirm)add("revive","确认复活","♥",()=>revive(false),String(m.revival.fee));
      if(m.revival.canPay)add("paidRevive","付费复活","♥+",()=>revive(true),String(m.revival.cost));
      return result;
    }
    if(m.canBuy)add("ammo","补充弹药","◉+",buy,String(m.ammoCost));
    if(m.canHeal)add("heal","购买回血","♥+",heal,String(m.healCost));
    if(status.focus?.canSpin)add("spin","小陀螺","↻",toggleSpin,status.focus.spin?"✓":"×");
    const radar=status.radarMap?.summary[r.team];
    if(radar){add("radar","雷达地图","⌖",()=>worldAction("radar"),showRadar?"✓":"×");if(radar.opportunities>0&&!radar.doubleUntil&&!m.dart?.blind)add("double","双倍易伤","⌖",controller.radarDouble,"×2");}
    if(m.rune&&!m.rune.active&&!m.rune.buff&&m.rune.available>0&&!m.revival?.weak)add("rune","激活能量机关","✺",controller.rune,String(m.rune.available));
    if(m.stance){
      const stance=m.stance;
      if(m.coins>=stance.commandCost&&stance.control==="auto")for(const [kind,label,symbol] of [["supply","标记补给区","+"],["outpost","标记前哨站","⚑"],["central","标记中心区","◎"],["highpoint","标记高地","▲"]] as const)add("mark-"+kind,label,symbol,()=>controller.sentryMark(kind),String(stance.commandCost));
      if(m.coins>=stance.commandCost&&stance.cooldown<=0){
        for(const [mode,label,symbol] of [["attack","攻击姿态","✦"],["defense","防御姿态","⬟"],["move","移动姿态","➜"]] as const)if(stance.mode!==mode||stance.enhanced)add("stance-"+mode,label,symbol,()=>controller.stance(mode,false));
        if(!stance.enhanced&&stance.remaining[stance.mode]>0)add("enhance","强化姿态","⇈",()=>controller.stance(stance.mode,true),String(Math.ceil(stance.remaining[stance.mode])));
      }
    }
    if(m.armor?.canFortify)add("armor","装甲增益","⬟",()=>controller.armorFortify(),String(m.armor.available));
    if(m.dart){
      if(m.dart.canSelect)add("dartMode","飞镖目标","➤",()=>{const modes:DartMode[]=m.dart!.phase==="open"?["fixed","randomFixed","randomMoving","terminalMoving"]:["outpost","fixed","randomFixed","randomMoving","terminalMoving"];controller.dartSelect(modes[(modes.indexOf(m.dart!.mode)+1)%modes.length]);},({outpost:"⚑",fixed:"◆",randomFixed:"◇",randomMoving:"↔",terminalMoving:"⇆"})[m.dart.mode]);
      if(m.dart.canOpen)add("dartOpen","开启舱门","⇧",controller.dartOpen,String(m.dart.remaining));
      if(m.dart.canFire)add("dartFire","发射飞镖","➤",controller.dartFire,String(m.dart.remaining));
    }
    if(m.energy?.pickup)add("pickup","拾取能量块","⬒",pickup);
    if(m.energy?.canDrop)add("drop","放下能量块","⬓",drop);
    if(m.launcher?.canInstall)add("install","安装发射机构","⊕",install,"42");
    if(m.launcher?.canRemove)add("detach","拆卸发射机构","⊖",detachLauncher,"42");
    for(const level of m.technology?.available??[])add("assembly-"+level,"科技装配","⬡",()=>assembly(level),String(level));
    for(const action of m.technology?.actions??[])add("step-"+action.core,(action.core==="red"?"红方":"蓝方")+"装配",({2:"⇥",3:"↑",4:"↶",5:"↻",6:"✓"})[action.step],()=>assemblyStep(action.core,action.step,action.angle),action.step===5?String(action.angle)+"°":undefined,action.core==="red"?"#ff7777":"#70baff");
    if(m.technology?.canCancel)add("cancelAssembly","取消装配","×",cancel);
    return result;
  }
  function runWorldCommand(action:WorldCommand){
    if(action.disabled)return;
    clearWorldHover();audio.unlock();action.run();invalidate();
  }
  function pickWorld(x=0,y=0){
    const action=worldControls?.pick(x,y);
    if(!action)return false;
    runWorldCommand(action);return true;
  }
  function startBasicLesson(){
    if(!match||!terrain)return;
    const red=fieldRobots.find(r=>r.object.name===lessonRobot)!;
    const blue=fieldRobots.find(r=>groundIdentity(r.object.name)?.team==="blue"&&groundIdentity(r.object.name)?.kind==="infantry")!;
    const onRoad=(x:number,z:number)=>new THREE.Vector3(x,terrain!.heightAt(x,z),z);
    const goal=onRoad(5.5,5.5),start=onRoad(7.5,5.5),target=onRoad(lesson.topic==="basic-drive"?5.1:3.2,5.5);
    const topic=lesson.topic;
    if(["basic-drive","basic-aim","basic-fire","basic-hud","basic-practice"].includes(topic)){
      if(topic==="basic-fire"||topic==="basic-hud")start.copy(goal);
      red.position.copy(start);blue.position.copy(target);
      red.object.rotation.y=Math.PI/2;blue.object.rotation.y=-Math.PI/2;
      red.object.updateMatrixWorld(true);blue.object.updateMatrixWorld(true);poseShotIndex=undefined;
      // Disclosed training preset only; subsequent consumption/damage uses the ordinary referee.
      match.robots.find(r=>r.id===red.object.name)!.ammo=20;
    }else start.copy(red.position);
    basic={red,blue,start,goal,manual:false,since:0,origin:explorer.clone(),hit:0,path:[red.position.clone()]};
    if(isResourceTopic(topic))configureResourceLesson();
    basicVisuals??=createBasicTeachingVisuals(scene,fieldRobots.filter(r=>r!==red&&r!==blue).map(r=>r.object),terrain,host);
    basicVisuals.visible(true,isResourceTopic(topic)?topic!=="resource-performance":["basic-drive","basic-aim","basic-fire","basic-hud","basic-practice"].includes(topic));
    if(isResourceTopic(topic))observe(red.object.name);
    else if(topic==="basic-explore")worldAction("free");else setView("all",true);
    pause(true);publish();
  }
  function startBasicPractice(){
    if(!basic||!match||lesson.error)return;
    const topic=lesson.topic;
    // A fresh exercise never inherits a demonstration's hit or position.
    enterTeaching(topic);
    if(!basic||!match)return;
    basic.manual=true;lesson.step=0;pause(false);
    if(topic==="resource-performance"){
      selectInfantryPerformance(match,basic.red.object.name,{chassis:"hp",launcher:"cooling"});
    }else beginMatch();
    if(topic!=="basic-explore"&&topic!=="basic-practice"&&topic!=="basic-views"&&topic!=="basic-take")observe(basic.red.object.name);
    publish();invalidate();
  }
  // Teaching config changes only the initial scenario, never subsequent outcomes.
  // Same CAD road, support tests and real projectile path as the basic chapter.
  function configureResourceLesson(){
    if(!basic||!match||!terrain)return;
    const b=basic,r=match.robots.find(r=>r.id===b.red.object.name)!,enemy=match.robots.find(r=>r.id===b.blue.object.name)!;
    b.resource={received:0,healed:0,credited:0,history:[]};
    const topic=lesson.topic;
    const supply=["resource-supply","resource-revive","resource-ammo","resource-practice"].includes(topic);
    const pose=(bot:Robot,x:number,z:number,yaw:number)=>{
      bot.position.set(x,terrain!.heightAt(x,z),z);bot.object.rotation.y=yaw;bot.object.updateMatrixWorld(true);
    };
    if(supply){
      pose(b.red,12,-3.9,Math.PI);pose(b.blue,12,-1.6,0);
      b.goal.set(12,terrain.heightAt(12,-5),-5);
    }else if(topic==="resource-power")pose(b.red,10.5,5.75,Math.PI/2);
    else if(topic!=="resource-performance"){
      pose(b.red,5.5,5.5,Math.PI/2);pose(b.blue,3.2,5.5,-Math.PI/2);
    }
    b.start.copy(b.red.position);b.path=[b.start.clone()];poseShotIndex=undefined;
    switch(topic){
      case "resource-health":r.hp=50;enemy.ammo=20;break;
      case "resource-supply":r.hp=80;match.sides.red.base=5000;break;
      case "resource-revive":r.hp=20;enemy.ammo=30;selectInfantryPerformance(match,enemy.id,{chassis:"hp",launcher:"burst"});break;
      case "resource-coins":match.elapsed=58;break;
      case "resource-ammo":break;
      case "resource-heat":r.ammo=30;break;
      case "resource-xp":r.ammo=10;r.xp=469;break;
      case "resource-performance":{
        const peer=match.robots.find(r=>r.id==="red-2027-infantry-04")!;
        selectInfantryPerformance(match,peer.id,{chassis:"power",launcher:"burst"});break;
      }
      case "resource-practice":r.hp=120;r.ammo=5;enemy.ammo=3;break;
    }
    b.resource.history.push({at:match.elapsed,heat:r.heat,limit:r.heatLimit});
  }
  function resourceShot(shooter:Robot,target:Robot){
    if(!match||shotIntents.has(shooter))return;
    const r=match.robots.find(r=>r.id===shooter.object.name),victim=match.robots.find(r=>r.id===target.object.name);
    if(!r||!victim?.hp||!canFire(match,r))return;
    const from=shooter.object.getObjectByName("weapon-muzzle")!.getWorldPosition(new THREE.Vector3());
    const point=visiblePoints(from,target,shotRoots(),shotIndex(),shooter.object,true)[0];
    if(point)shotIntents.set(shooter,{point});
  }
  function resourcePowerInput(step:number){
    if(step===1||step===2){move(-1,{f:1,r:0},true);if(step===2)touchAction(-2,"ShiftLeft",true);}
    else if(step===4)move(-1,{f:-1,r:0},true);
  }
  function resumeResourceDemo(){
    if(lesson.topic==="resource-power")resourcePowerInput(lesson.step);
  }
  function advanceResourceLesson(){
    const b=basic;if(!b?.resource||!match||lesson.step<0||lesson.finished||lesson.done||lesson.error)return;
    const data=b.resource,r=match.robots.find(r=>r.id===b.red.object.name)!;
    const at=match.elapsed,age=at-b.since,topic=lesson.topic;
    const step=(n:number)=>{lesson.step=n;b.since=at;};
    const route=(p:THREE.Vector3)=>setBotGoal(b.red,p,.04);
    const inside=()=>zonesAtPosition(b.red.position).includes("red-supply");
    const supplied=()=>activeZone(match!,r,"red-supply");
    const finish=()=>{clearInput();botPaths.clear();shotIntents.clear();lesson.finished=true;pause(true);};
    const revival=revivalStatus(match,r);
    if(topic==="resource-heat"&&Math.floor(data.history.at(-1)!.at*10+1e-8)<Math.floor(at*10+1e-8))sampleHeat(r);
    if(b.manual){
      if(topic==="resource-practice"&&r.hp<=0){lesson.error="已战亡，重播后尝试更早撤离";finish();return;}
      if(topic==="resource-health"||topic==="resource-revive"){
        if(driving===b.red&&r.hp>0&&!revival.immune)resourceShot(b.blue,b.red);
      }
      if(topic==="resource-practice"&&driving===b.red){
        // A limited stationary opponent supplies real return fire; learners
        // decide when to stop, retreat and exchange resources.
        if(data.received<40&&r.hp>40&&!inside()&&b.red.position.distanceTo(b.start)<.8)resourceShot(b.blue,b.red);
        if(b.hit>0&&data.healed>0&&data.credited>0&&match.sides.red.purchased>0&&inside()&&supplied()&&r.hp>=r.maxHp*.8&&r.ammo>0&&!r.thermalLock&&!revival.weak&&chassisStatus(match,r).locked===0){
          lesson.done=true;finish();
        }
      }
      return;
    }
    if(age>25){lesson.error="演示未达到实际裁判条件，请重播";finish();return;}
    switch(topic){
      case "resource-health":
        if(lesson.step===0){resourceShot(b.blue,b.red);if(r.hp===0)step(1);}
        else if(age>=2)finish();
        break;
      case "resource-supply":
        if(lesson.step===0){route(b.goal);step(1);}
        else if(lesson.step===1&&inside()&&supplied()&&data.healed>=30){route(b.start);step(2);}
        else if(lesson.step===2&&!inside()&&!supplied()){step(3);}
        else if(lesson.step===3&&age>=1.5)finish();
        break;
      case "resource-revive":
        if(lesson.step===0){resourceShot(b.blue,b.red);if(r.hp===0)step(1);}
        else if(lesson.step===1&&revival.canConfirm&&reviveRobot(match,r.id)){step(2);}
        else if(lesson.step===2&&age>=1.5){route(b.goal);step(3);}
        else if(lesson.step===3&&inside()&&!revival.weak){step(4);}
        else if(lesson.step===4&&age>=1){route(b.start);step(5);}
        else if(lesson.step===5&&!inside()&&!supplied()&&!revival.immune&&b.red.position.distanceTo(b.start)<.1){step(6);}
        else if(lesson.step===6){resourceShot(b.blue,b.red);if(r.hp===0)step(7);}
        else if(lesson.step===7&&age>=1&&revival.canPay&&reviveRobot(match,r.id,true)){step(8);}
        else if(lesson.step===8&&!revival.weak&&!revival.immune&&r.powerBoostUntil<=at&&age>=4.5)finish();
        break;
      case "resource-coins":
        if(lesson.step===0&&match.sides.red.coins===900&&match.sides.blue.coins===900){step(1);}
        else if(lesson.step===1&&age>=1&&purchaseAmmo(match,r.id)){step(2);}
        else if(lesson.step===2&&r.pendingAmmoAt===null&&data.credited===100){step(3);}
        else if(lesson.step===3&&age>=1.5)finish();
        break;
      case "resource-ammo":
        if(lesson.step===0&&purchaseAmmo(match,r.id)){step(1);}
        else if(lesson.step===1&&r.pendingAmmoAt===null&&r.ammo===100){route(b.goal);step(2);}
        else if(lesson.step===2&&inside()&&supplied()&&purchaseAmmo(match,r.id)){step(3);}
        else if(lesson.step===3&&age>=1.5){route(b.start);step(4);}
        else if(lesson.step===4&&!inside()&&!supplied()&&b.red.position.distanceTo(b.start)<.1){resourceShot(b.red,b.blue);if(r.ammo===109)step(5);}
        else if(lesson.step===5&&b.hit>0&&age>=1.5)finish();
        break;
      case "resource-heat":
        if(lesson.step===0){resourceShot(b.red,b.blue);if(r.thermalLock==="cooling"){shotIntents.delete(b.red);step(1);}}
        else if(lesson.step===1&&!r.thermalLock&&r.heat===0){step(2);}
        else if(lesson.step===2&&age>=1.5)finish();
        break;
      case "resource-power":
        if(lesson.step===0){takeControl();if(driving===b.red){step(1);resourcePowerInput(1);}}
        else if(lesson.step===1&&b.red.position.distanceTo(b.start)>.75&&r.powerBuffer===60){b.origin.copy(b.red.position);step(2);resourcePowerInput(2);}
        else if(lesson.step===2&&chassisStatus(match,r).locked>0){move(-1,null);touchAction(-2,"ShiftLeft",false);step(3);}
        else if(lesson.step===3&&chassisStatus(match,r).locked===0){b.origin.copy(b.red.position);step(4);resourcePowerInput(4);}
        else if(lesson.step===4&&b.red.position.distanceTo(b.origin)>.5){move(-1,null);interact(false);step(5);}
        else if(lesson.step===5&&age>=1.5)finish();
        break;
      case "resource-xp":
        if(lesson.step===0){resourceShot(b.red,b.blue);if(robotLevel(r,match)>=2&&b.hit>0){shotIntents.delete(b.red);step(1);}}
        else if(lesson.step===1&&age>=2)finish();
        break;
      case "resource-performance":
        if(lesson.step===0&&age>=2){observe("red-2027-infantry-04");step(1);}
        else if(lesson.step===1&&age>=2)finish();
        break;
    }
  }
  function returnBasicControl(){
    if(!basic||driving)return;
    observed=null;radarPerspective="all";spawnExplorer();setView("first",true);
    if(basic.manual&&lesson.topic==="basic-practice"&&lesson.step===5&&atControl()){
      lesson.step=6;lesson.done=true;lesson.finished=true;pause(true);
    }
    publish();invalidate();
  }
  function teachingAim(shooter:Robot,target:Robot){
    const from=shooter.object.getObjectByName("weapon-muzzle")!.getWorldPosition(new THREE.Vector3());
    return visiblePoints(from,target,shotRoots(),shotIndex(),shooter.object).map(point=>previewWeaponAt(shooter.object,point,projectileSpeed(false))).find(a=>!!a);
  }
  // Read-only QA observation: a learner's stopping position need not match
  // the demonstration. Tests still send actual mouse and fire input.
  if(traceEnabled)Object.defineProperty(canvas,"__qaBasicAim",{get:()=>{
    const aim=basic&&teachingAim(basic.red,basic.blue);
    return aim?{yaw:aim.yaw,pitch:aim.pitch,settled:!aimingManual()}:null;
  }});
  function aimBasicDemo(){
    const aim=basic?.aim;
    if(!aim)return;
    turn(-angleDelta(look.yaw,aim.yaw)/(.0035*settings.sensitivity),(look.pitch-aim.pitch)/(.0035*settings.sensitivity*(settings.invertY?-1:1)));
  }
  function resumeBasicDemo(){
    if(!basic||basic.manual||lesson.finished||lesson.error)return;
    const step=lesson.step;
    switch(lesson.topic){
      case "basic-explore":
        if(step===1)move(-1,{f:.6,r:0},true);
        if(step===2)touchAction(-2,"Space",true);
        break;
      case "basic-drive":
        if(step===1||step===4)move(-1,{f:.65,r:0},true);
        if(step===3)move(-1,{f:0,r:1},true);
        break;
      case "basic-aim":if(step===1)aimBasicDemo();break;
      case "basic-fire":case "basic-hud":
        if(step===2)aimBasicDemo();
        if(step===3&&!basic.hit)trigger("basic-demo",true);
        break;
    }
  }
  function advanceBasicLesson(){
    const b=basic;
    if(!b||!match||lesson.step<0||lesson.finished||lesson.error)return;
    const at=match.elapsed,age=at-b.since;
    const stage=(n:number)=>{lesson.step=n;b.since=at;};
    const finish=()=>{clearInput();lesson.finished=true;pause(true);};
    const choose=()=>{radarPerspective="all";observe(b.red.object.name);};
    const enter=()=>{choose();takeControl();};
    const exit=()=>{if(driving)interact(false);};
    const last=b.path.at(-1)!;
    if(b.red.position.distanceTo(last)>.08){b.path.push(b.red.position.clone());if(b.path.length>300)b.path.shift();}
    if(b.manual){
      if(lesson.topic==="basic-practice"){
        if(lesson.step===0&&observed===b.red&&!driving&&(mode==="follow"||mode==="ai-first"))stage(1);
        if(lesson.step===1&&driving===b.red)stage(2);
        if(lesson.step===2&&driving===b.red&&b.red.position.distanceTo(b.start)>1.2&&b.red.position.distanceTo(b.goal)<.55)stage(3);
        if(lesson.step===3&&b.hit>0)stage(4);
        if(lesson.step===4&&!driving)stage(5);
        if(lesson.step>=2&&lesson.step<4&&!driving)stage(0);
      }
      return;
    }
    // Timed holds make demonstrations readable; movement and hit stages
    // advance only after the real controller/referee result.
    if(age>20){lesson.error="演示未达到实际操作条件，请重播";finish();return;}
    switch(lesson.topic){
      case "basic-explore":
        if(lesson.step===0){b.origin.copy(explorer);move(-1,{f:.6,r:0},true);stage(1);}
        else if(lesson.step===1&&explorer.distanceTo(b.origin)>.8){move(-1,null);setView("third",true);b.origin.copy(camera.position);touchAction(-2,"Space",true);stage(2);}
        else if(lesson.step===2&&camera.position.y>b.origin.y+2){touchAction(-2,"Space",false);stage(3);}
        else if(lesson.step===3&&age>2)finish();
        break;
      case "basic-views":
        if(lesson.step===0&&age>2){setView("top",true);stage(1);}
        else if(lesson.step===1&&age>2){choose();stage(2);}
        else if(lesson.step===2&&age>2){setView("ai-first",true);stage(3);}
        else if(lesson.step===3&&age>2){setView("follow",true);stage(4);}
        else if(lesson.step===4&&age>2)finish();
        break;
      case "basic-take":
        if(lesson.step===0){observe("red-2027-sentry-07");stage(1);}
        else if(lesson.step===1&&age>2){choose();stage(2);}
        else if(lesson.step===2&&age>2){takeControl();if(driving===b.red)stage(3);}
        else if(lesson.step===3&&age>2){exit();stage(4);}
        else if(lesson.step===4&&age>2)finish();
        break;
      case "basic-drive":
        if(lesson.step===0){enter();if(driving===b.red){move(-1,{f:.65,r:0},true);stage(1);}}
        else if(lesson.step===1&&Math.hypot(b.red.position.x-b.blue.position.x,b.red.position.z-b.blue.position.z)<=b.red.radius+b.blue.radius+.025&&motionFor(b.red).speed===0){move(-1,null);b.origin.copy(b.red.position);stage(2);}
        else if(lesson.step===2&&age>.6){move(-1,{f:0,r:1},true);stage(3);}
        else if(lesson.step===3&&b.red.position.z<b.blue.position.z-b.red.radius-b.blue.radius-.15){move(-1,null);move(-1,{f:.65,r:0},true);stage(4);}
        else if(lesson.step===4&&b.red.position.x<b.blue.position.x-.6){move(-1,null);exit();stage(5);}
        else if(lesson.step===5&&age>2)finish();
        break;
      case "basic-aim":
        if(lesson.step===0){enter();if(driving===b.red){b.aim={yaw:look.yaw-.63,pitch:look.pitch+.105};aimBasicDemo();stage(1);}}
        else if(lesson.step===1&&age>1&&!aimingManual()){exit();stage(2);}
        else if(lesson.step===2&&age>2)finish();
        break;
      case "basic-fire":case "basic-hud":
        if(lesson.step===0){enter();if(driving===b.red)stage(1);}
        else if(lesson.step===1){
          const aim=teachingAim(b.red,b.blue);
          if(!aim){lesson.error="目标装甲不可见，请重播";finish();return;}
          b.aim={yaw:aim.yaw,pitch:aim.pitch};aimBasicDemo();
          stage(2);
        }else if(lesson.step===2&&age>.4&&!aimingManual()){trigger("basic-demo",true);stage(3);}
        else if(lesson.step===3&&b.hit>0){trigger("basic-demo",false);stage(4);}
        else if(lesson.step===4&&age>2){exit();observe(b.blue.object.name);stage(5);}
        else if(lesson.step===5&&age>2)finish();
        break;
    }
  }
  // Intro lessons reuse the actual arena and the same referee. Camera shots
  // teach identity/location; only the outcome example presets a legal score.
  function startIntroLesson(){
    if(!match)return;
    if(lesson.topic==="intro-outcome"){
      match.elapsed=418;match.sides.red.base=5000;match.sides.red.controlTicks=100;
    }
    showShot({kind:"all"});pause(true);publish();
  }
  function advanceIntroLesson(){
    if(!match||lesson.step<0||lesson.finished||lesson.error)return;
    const elapsed=match.elapsed;
    const finish=()=>{lesson.finished=true;pause(true);};
    if(lesson.topic==="intro-lineup"){
      const roster=GROUND_ROSTER.filter(r=>r.team==="red");
      const stage=Math.min(roster.length+1,Math.floor(elapsed/3)+1);
      if(stage!==lesson.step){
        lesson.step=stage;
        if(stage<=roster.length)showShot({kind:"follow",robot:roster[stage-1].id});
        else{showShot({kind:"all"});finish();}
      }
    }else if(lesson.topic==="intro-field"){
      const shots:Shot[]=[
        {kind:"detail",team:"red",object:"base"},
        {kind:"detail",team:"red",object:"outpost"},
        {kind:"detail",team:"red",object:"core"},
        {kind:"detail",team:"red",object:"rune"},
      ];
      // Give the initial overview time to be read before the first detail.
      const stage=Math.min(shots.length+1,Math.floor(elapsed/3));
      if(stage!==lesson.step){
        lesson.step=stage;
        if(stage<=shots.length)showShot(shots[stage-1]);
        else{setView("top",true);finish();}
      }
    }else if(lesson.topic==="intro-flow"&&elapsed>=5)finish();
  }
  function startTerritoryLesson(){
    if(!match||!terrain)return;
    const red=fieldRobots.find(r=>r.object.name===lessonRobot)!;
    const blue=fieldRobots.find(r=>groundIdentity(r.object.name)?.team==="blue"&&groundIdentity(r.object.name)?.kind==="infantry")!;
    const support=terrain;
    const isArea=(p:THREE.Vector3)=>zonesAtPosition(p).some(id=>id==="blue-central"||id==="blue-outpost");
    function approach(bot:Robot,id:ZoneId,preferred:readonly [number,number],practice=false){
      const zone=ARENA_ZONES.find(z=>z.id===id)!;
      const occupants=fieldRobots.filter(r=>r!==bot);
      const legal=(x:number,z:number)=>{
        const h=support.heightAt(x,z);
        const y=supportedHeight(support,x,z,bot.radius,h,.23);
        if(y===null||occupants.some(r=>Math.abs(r.position.y-y)<1.15&&Math.hypot(r.position.x-x,r.position.z-z)<r.radius+bot.radius))return null;
        return new THREE.Vector3(x,y,z);
      };
      const [x,z]=preferred;
      const candidates:{from:THREE.Vector3;to:THREE.Vector3}[]=[];
      for(const [ox,oz] of [[0,0],[.15,0],[-.15,0],[0,.2],[0,-.2],[.3,.3],[-.3,-.3],[zone.goal[0]-x,zone.goal[1]-z]]){
        const to=legal(x+ox,z+oz);if(!to||![[0,0],[.02,0],[-.02,0],[0,.02],[0,-.02]].every(([dx,dz])=>zonesAtPosition({x:to.x+dx,y:to.y,z:to.z+dz}).includes(id)))continue;
        for(let d=0;d<16;d++){
          const a=d*Math.PI/8;
          for(const distance of [.8,1,1.2,1.4,1.6,2]){
            const from=legal(to.x+Math.cos(a)*distance,to.z+Math.sin(a)*distance);
            if(!from||isArea(from))continue;
            const moved=moveOnArena(support,from.clone(),to.x-from.x,to.z-from.z,bot.radius,.23,occupants.filter(r=>Math.abs(r.position.y-from.y)<1.15));
            if(moved.distanceTo(to)<.07)candidates.push({from,to});
          }
        }
      }
      // Prefer proximity to the selected valid zone point, then a readable approach.
      candidates.sort((a,b)=>Math.hypot(a.to.x-x,a.to.z-z)-Math.hypot(b.to.x-x,b.to.z-z)||Math.abs(a.from.distanceTo(a.to)-1.6)-Math.abs(b.from.distanceTo(b.to)-1.6));
      // The practice approach needs enough *continuous* legal contact to
      // accommodate normal human reaction time at the actual chassis speed.
      // Test the same CAD footprint and the same referee polygon as driving.
      function stoppingRoom({from,to}:{from:THREE.Vector3;to:THREE.Vector3}){
        const direction=to.clone().sub(from);direction.y=0;const length=direction.length();direction.normalize();
        const cursor=from.clone(),others=occupants.filter(r=>Math.abs(r.position.y-from.y)<1.15);
        let contact=0;
        for(let distance=0;distance<length+2.2;distance+=.1){
          const old=cursor.clone();
          moveOnArena(support,cursor,direction.x*.1,direction.z*.1,bot.radius,.23,others);
          if(Math.hypot(cursor.x-old.x,cursor.z-old.z)<.095)break;
          if(zonesAtPosition(cursor).includes(id)){contact+=.1;if(contact>=2)return contact;}
          else if(contact>0)break;
        }
        return contact;
      }
      let best=candidates[0];
      if(practice){
        let room=0;
        for(const candidate of candidates){
          const available=stoppingRoom(candidate);
          if(available>room){room=available;best=candidate;}
          if(room>=1.8)break;
        }
      }
      if(best){bot.position.copy(best.from);bot.object.rotation.y=Math.atan2(best.from.x-best.to.x,best.from.z-best.to.z);bot.object.updateMatrixWorld(true);}
      return best;
    }
    const b=approach(blue,"blue-outpost",[-2.25,4]),r=approach(red,"blue-central",[-3.1,1.6],true);
    if(traceEnabled)canvas.dataset.approaches=JSON.stringify({r:r&&{from:r.from.toArray(),to:r.to.toArray()},b:b&&{from:b.from.toArray(),to:b.to.toArray()}});
    if(!r||!b){lesson.error="未找到合法的阵地教学路径";publish();return;}
    territoryLesson={red,blue,redStart:r.from,blueStart:b.from,redGoal:r.to,blueGoal:b.to,since:0,practiceCaptured:false};
    territoryVisuals??=createTerritoryTeachingVisuals(scene,support,red.object,blue.object,host,mechanism?.parts.getObjectByName("blue-outpost-assembly"),fieldRobots.filter(bot=>bot!==red&&bot!==blue).map(bot=>bot.object));
    territoryVisuals.visible(true);
    for(const bot of [red,blue])match.robots.find(r=>r.id===bot.object.name)!.ammo=3;
    // Initial positions and damaged health are declared teaching presets.
    if(lesson.topic==="benefit"){const bState=match.robots.find(r=>r.id===blue.object.name)!;bState.hp=Math.floor(bState.maxHp/2);}
    beginMatch();
    if(lesson.topic==="practice"){
      lesson.step=10;showShot({kind:"follow",robot:red.object.name});
      red.object.getObjectByName("gimbal")!.rotation.y=Math.atan2(red.position.x-r.to.x,red.position.z-r.to.z)-red.object.rotation.y;
      red.object.updateMatrixWorld(true);
    }else frameTeaching();
    pause(true);
    publish();
  }
  function frameTeaching(){
    const g=territoryLesson;if(!g||driving)return;
    if(mode!=="detail")setView("detail",true);
    const bounds=new THREE.Box3().setFromObject(g.red.object).union(new THREE.Box3().setFromObject(g.blue.object));
    bounds.expandByPoint(g.redStart).expandByPoint(g.blueStart).expandByPoint(g.redGoal).expandByPoint(g.blueGoal).expandByScalar(.85);
    if(lesson.topic==="building"){const [x,z]=ARENA_ZONES.find(z=>z.id==="blue-outpost")!.goal;bounds.expandByPoint(new THREE.Vector3(x,3.5,z));}
    controls.target.copy(frameArena(camera,"all",bounds));controls.update();invalidate();
  }
  function advanceTerritoryLesson(){
    const g=territoryLesson;
    if(!g||!match||lesson.error||lesson.done||lesson.finished||lesson.step===-1)return;
    const area=territoryStatus(match,"blue","outpost"),at=match.elapsed,age=at-g.since;
    const goal=(bot:Robot,p:THREE.Vector3)=>setBotGoal(bot,p,.015);
    const stage=(step:number)=>{lesson.step=step;g.since=at;};
    const finish=()=>{lesson.finished=true;botPaths.clear();pause(true);};
    const inCentral=()=>zonesAtPosition(g.red.position).includes("blue-central");
    const inArea=()=>zonesAtPosition(g.red.position).some(id=>id==="blue-central"||id==="blue-outpost");
    if(age>(lesson.topic==="practice"?90:40)&&(lesson.topic!=="practice"||driving===g.red)){
      lesson.error="未满足演示条件，请重播";pause(true);return;
    }
    if(lesson.topic==="practice"){
      if(driving===g.red){
        if(!g.practiceCaptured&&area.controller==="red"&&!area.full&&inCentral())g.practiceCaptured=true;
        else if(g.practiceCaptured&&!inArea()&&!area.contested&&area.controller==="blue"&&area.full){lesson.done=true;finish();}
      }
      return;
    }
    if(lesson.step===0){
      if(lesson.topic==="building"){
        if(age<2)return;
        // Explicit virtual referee inputs, not simulated physical projectile travel.
        const r=match.robots.find(r=>r.id===g.red.object.name)!;
        for(let i=0;i<100&&match.sides.blue.outpost>0;i++){if(!damageTarget(match,r,{type:"outpost",team:"blue"}))break;}
        stage(1);return;
      }
      goal(g.red,g.redGoal);
      if(lesson.topic==="field"||lesson.topic==="benefit")goal(g.blue,g.blueGoal);
      stage(1);return;
    }
    switch(lesson.topic){
      case "field":case "benefit":
        if(area.activated.red&&area.activated.blue){if(lesson.step===1)stage(2);else if(age>=3)finish();}
        break;
      case "activation":
        if(lesson.step===1&&area.activated.red){stage(2);}
        else if(lesson.step===2&&age>=.5){goal(g.red,g.redStart);stage(3);}
        else if(lesson.step===3&&!area.activated.red&&!inArea())finish();
        break;
      case "capture":if(area.controller==="red"&&!area.full)finish();break;
      case "contest":
        if(lesson.step===1&&area.progress>=10){goal(g.blue,g.blueGoal);stage(2);}
        else if(lesson.step===2&&area.contested)stage(3);
        else if(lesson.step===3&&age>=3){goal(g.red,g.redStart);stage(4);}
        else if(lesson.step===4&&!area.activated.red&&area.progress===0)finish();
        break;
      case "recovery":
        if(lesson.step===1&&area.controller==="red"&&!area.full){stage(2);}
        else if(lesson.step===2&&age>=2){goal(g.red,g.redStart);stage(3);}
        else if(lesson.step===3&&area.controller==="blue"&&area.full&&!area.activated.red)finish();
        break;
      case "building":
        if(match.sides.blue.outpost===500&&match.sides.blue.outpostOwner==="red"&&area.full)finish();
        break;
    }
  }
  function pickup(){
    const robot=activeRobot();
    if(match&&driving&&robot){
      const unit=energyStatus(match,robot,driving.position).pickup;
      if(unit)pickupEnergy(match,robot.id,driving.position,unit);
      coreGeometry?.applyTechnology(match);publish();invalidate();
    }
  }
  function drop(){
    if(match&&driving){
      dropEnergy(match,driving.object.name,driving.position);
      coreGeometry?.applyTechnology(match);publish();invalidate();
    }
  }
  function assembly(level:Difficulty){
    if(match&&driving){beginAssembly(match,driving.object.name,driving.position,level);coreGeometry?.applyTechnology(match);publish();invalidate();}
  }
  function assemblyStep(core:Team,step:2|3|4|5|6,angle:number){
    if(match&&driving){assemblyAction(match,driving.object.name,driving.position,core,step,angle);coreGeometry?.applyTechnology(match);publish();invalidate();}
  }
  function cancel(){
    if(match&&driving){cancelAssembly(match,driving.object.name,driving.position);coreGeometry?.applyTechnology(match);publish();invalidate();}
  }
  function install(){
    if(match&&driving){installLauncher(match,driving.object.name,driving.position);syncLaunchers();publish();invalidate();}
  }
  function detachLauncher(){if(match&&driving){removeLauncher(match,driving.object.name,driving.position);syncLaunchers();publish();invalidate();}}
  function trigger(source:string,pressed:boolean){
    if(!pressed){triggers.delete(source);return;}
    if(!ready||paused||document.hidden||!isPlaying(mode)||!manualRobot()||match?.phase!=="running"||!activeRobot()?.hp||triggers.has(source))return;
    if(!triggers.size)shotRequested=true;
    triggers.add(source);
    invalidate();
  }
  function fire() {
    const robot=activeRobot();
    if(!ready||paused||document.hidden||!isPlaying(mode)||!driving||!manualRobot()||!match||!map||!robot||!canFire(match,robot))return;
    const origin=new THREE.Vector3(),direction=new THREE.Vector3();
    if(readRobotSight(driving.object,origin,direction))shoot(driving,origin,direction);
  }
  function syncMechanisms(){
    if(!match||!mechanism)return;
    mechanism.apply(match.pose);mechanism.applyDart(match);
    mechanism.setRuneLights(runeLights(match,"red"),runeLights(match,"blue"));
    coreGeometry?.applyTechnology(match);syncLaunchers();poseShotIndex=undefined;
  }
  function airClear(v:AirVehicle,to:THREE.Vector3){
    const delta=to.clone().sub(v.position),distance=delta.length();if(distance<1e-8)return true;
    const roots=shotRoots(),index=shotIndex(),direction=delta.divideScalar(distance);
    for(const [x,z] of [[0,0],[-.066,-.066],[.066,-.066],[-.066,.066],[.066,.066]]){
      const from=v.position.clone().add(new THREE.Vector3(x,Math.sign(direction.y)*.026,z));
      if(traceArenaShot(radarRay,roots,from,direction,distance,index))return false;
    }
    return true;
  }
  function shotRoots(){
    return [map!,ground,benchModules,...fieldRobots.map(r=>r.object)];
  }
  function trace(robot:Robot,from:THREE.Vector3,direction:THREE.Vector3){
    if(!map)return undefined;
    const roots=shotRoots();
    return traceArenaShot(shotRay,roots,from,direction,SHOT_RANGE,shotIndex(),robot.object);
  }
  // Virtual sensing approximation: exact CAD occlusion, no invented sensor
  // accuracy or RF decoding. Sample only positions actually visible to radar.
  function visiblePoints(from:THREE.Vector3,robot:Robot,roots:THREE.Object3D[],index:ShotIndex,exclude?:THREE.Object3D,firstOnly=false){
    const points:THREE.Vector3[]=[];
    for(const {object,center} of armorCenters.get(robot)??[]){
      const point=object.localToWorld(center.clone()),delta=point.clone().sub(from),distance=delta.length();
      if(distance<.001||distance>SHOT_RANGE)continue;
      const hit=traceArenaShot(radarRay,roots,from,delta.divideScalar(distance),distance+.04,index,exclude);
      const target=arenaHitTarget(hit,delta);
      if(hit&&target?.type==="robot"&&target.id===robot.object.name){points.push(hit.point.clone());if(firstOnly)break;}
    }
    return points;
  }
  function visibleRobot(from:THREE.Vector3,robot:Robot,roots:THREE.Object3D[],index:ShotIndex,exclude?:THREE.Object3D){
    // Two silhouette points are sufficient for this virtual line-of-sight
    // sensor. It does not require an exposed armor detector or aim solution.
    for(const height of [robot.height*.8,robot.height*.45]){
      const delta=robot.position.clone().add(new THREE.Vector3(0,height,0)).sub(from),distance=delta.length();
      if(distance<.001||distance>SHOT_RANGE)continue;
      const hit=traceArenaShot(radarRay,roots,from,delta.divideScalar(distance),distance+.04,index,exclude);
      for(let node=hit?.object;node;node=node.parent??undefined)if(node===robot.object)return true;
    }
    return false;
  }
  function sampleRadar():RadarReport[]{
    if(!match||match.phase!=="running")return [];
    const reports:RadarReport[]=[];
    const roots=shotRoots(),index=shotIndex();
    for(const team of ["red","blue"] as const)for(const robot of fieldRobots){
      if(visibleRobot(radarOrigins[team],robot,roots,index))
        reports.push({team,id:robot.object.name,point:{x:robot.position.x,z:robot.position.z}});
    }
    return reports;
  }
  function updateBots() {
    const decisionAt=performance.now();
    const currentMatch=match,currentTerrain=terrain;
    if(!currentMatch||!currentTerrain||!mechanism)return;
    const field=fieldRobots;
    const available=field.filter(bot=>bot!==manualRobot());
    const bot=available[botCursor++%available.length];
    if(!bot)return;
    const state=currentMatch.robots.find(m=>m.id===bot.object.name)!;
    const identity=groundIdentity(state.id)!;
    if(!shotIntents.get(bot)?.combat)shotIntents.delete(bot);
    const strategy=strategies[state.team];
    const side=currentMatch.sides[state.team],enemyTeam=state.team==="red"?"blue":"red";
    const revival=revivalStatus(currentMatch,state);
    if(revival.dead){
      taskLog.push({at:currentMatch.elapsed,id:state.id,team:state.team,kind:"revive",score:0,reason:"战亡恢复流程",ms:performance.now()-decisionAt});
      botPaths.delete(bot);shotIntents.delete(bot);combatCadence.delete(bot);
      if(side.tech.attempt?.robot===state.id){
        if(!zonesAtPosition(bot.position).includes(`${state.team}-assembly`)){cancelAssembly(currentMatch,state.id,bot.position);return;}
        const axis=currentMatch.coreSockets[state.team]?.axis;
        if(axis){
          const target=bot.position.clone().add(new THREE.Vector3(axis.x,0,axis.z));
          setBotGoal(bot,target,.04);
        }
        return;
      }
      if(revival.canConfirm)reviveRobot(currentMatch,state.id);
      else if(revival.canPay&&side.coins>revival.cost+300&&currentMatch.elapsed>300)reviveRobot(currentMatch,state.id,true);
      return;
    }
    const active=field.filter(r=>r.object.userData.team===state.team&&currentMatch!.robots.some(m=>m.id===r.object.name&&m.hp>0));
    const roots=shotRoots(),index=shotIndex();
    const eye=bot.object.getObjectByName("driver-eye")?.getWorldPosition(new THREE.Vector3())??bot.position.clone().add(new THREE.Vector3(0,bot.height,0));
    // Sensor output consists of copied world points, never enemy object references.
    const sightings=field.filter(r=>r.object.userData.team!==state.team).flatMap(r=>{
      if(r.position.distanceToSquared(bot.position)>144||!visibleRobot(eye,r,roots,index,bot.object))return [];
      return [{id:r.object.name,position:r.position.clone(),lit:armorLit.get(r)!==false,radius:r.radius}];
    });
    const reports=mapTracks(state.team).filter(r=>r.team!==state.team&&!r.stale);
    const enemies=sightings.filter(r=>r.lit).sort((a,b)=>a.position.distanceToSquared(bot.position)-b.position.distanceToSquared(bot.position));
    const known=field.filter(r=>r.object.userData.team===state.team).map(r=>({position:r.position,radius:r.radius}));
    for(const report of reports){const y=currentTerrain.heightAt(report.x,report.z);if(Number.isFinite(y))known.push({position:new THREE.Vector3(report.x,y,report.z),radius:.4});}
    for(const seen of sightings)known.push({position:seen.position,radius:seen.radius});
    botObserved.set(bot,known.filter(r=>r.position!==bot.position).map(r=>({position:r.position.clone(),radius:r.radius})));
    const zoneGoal=(team:Team,kind:ZoneKind)=>{
      const zone=ARENA_ZONES.find(z=>z.team===team&&z.kind===kind)!;
      if(kind!=="assembly"&&zonesAtPosition(bot.position).includes(zone.id))return bot.position.clone();
      const previous=botPaths.get(bot)?.goal;
      if(kind!=="assembly"&&previous&&zonesAtPosition(previous).includes(zone.id)&&!known.some(r=>r.position!==bot.position&&Math.abs(r.position.y-previous.y)<1.15&&Math.hypot(r.position.x-previous.x,r.position.z-previous.z)<r.radius+bot.radius))return previous.clone();
      const [x,z]=zone.goal;
      const offsets=kind==="assembly"?[[0,0],[.2,-.2],[-.2,.2]]:state.sentry?[[0,0],[.5,.4],[-.5,-.4]]:identity.number==="03"?[[.5,.4],[0,0],[-.5,-.4]]:[[-.5,-.4],[0,0],[.5,.4]];
      for(const [dx,dz] of offsets){
        const p=new THREE.Vector3(x+dx,currentTerrain!.heightAt(x+dx,z+dz),z+dz);
        if(zonesAtPosition(p).includes(zone.id)&&supportedHeight(currentTerrain!,p.x,p.z,bot.radius,p.y,.23)!==null
          && !known.some(r=>r.position!==bot.position&&Math.abs(r.position.y-p.y)<1.15&&Math.hypot(r.position.x-p.x,r.position.z-p.z)<r.radius+bot.radius))return p;
      }
      return new THREE.Vector3(x,currentTerrain!.heightAt(x,z),z);
    };
    const supply=zoneGoal(state.team,"supply");
    const repair=ARENA_ZONES.filter(z=>z.kind==="outpost"&&controlsOutpost(currentMatch!,z.team,state.team,true))
      .flatMap(z=>{
        const p=zoneGoal(z.team,"outpost");
        return zonesAtPosition(p).includes(z.id)&&supportedHeight(currentTerrain!,p.x,p.z,bot.radius,p.y,.23)!==null?[p]:[];
      }).sort((a,b)=>a.distanceToSquared(bot.position)-b.distanceToSquared(bot.position))[0];
    const recovering=revival.weak||state.hp<state.maxHp*.55;
    if(state.hp<state.maxHp*.5&&canPurchaseHealth(currentMatch,state)&&side.coins>remoteHealthCost(currentMatch)+150)purchaseHealth(currentMatch,state.id);
    if(state.heavy&&launcherStatus(currentMatch,state,bot.position).canInstall){installLauncher(currentMatch,state.id,bot.position);syncLaunchers();poseShotIndex=undefined;}
    const needsLauncher=state.heavy&&state.launcher==="unlocked";
    const armed=!state.heavy||state.launcher==="ready"||state.launcher==="test";
    if(armed&&state.ammo+reserveAmmo(currentMatch,state)<(state.heavy?3:state.sentry?80:20))purchaseAmmo(currentMatch,state.id);
    if(state.heavy&&state.launcher==="test"&&canFire(currentMatch,state)){
      shotIntents.set(bot,{point:bot.position.clone().add(new THREE.Vector3(-Math.sin(bot.object.rotation.y)*10,bot.height,-Math.cos(bot.object.rotation.y)*10))});
    }
    const needAmmo=armed&&state.ammo+reserveAmmo(currentMatch,state)===0&&state.pendingAmmoAt===null;
    const fortressReady=currentMatch.elapsed>=180&&controlsOutpost(currentMatch,enemyTeam,state.team)&&!currentMatch.sides[enemyTeam].cover;
    const assault=fortressReady?active.filter(r=>r!==manualRobot()&&r.object.userData.team===state.team)
      .filter(r=>{const m=currentMatch!.robots.find(m=>m.id===r.object.name)!;return !m.heavy&&!revivalStatus(currentMatch!,m).weak&&(m.fortressHold>0||m.hp>=m.maxHp*.55);})
      .sort((a,b)=>Number((currentMatch!.robots.find(m=>m.id===b.object.name)?.fortressHold??0)>0)-Number((currentMatch!.robots.find(m=>m.id===a.object.name)?.fortressHold??0)>0)||a.radius-b.radius)[0]:undefined;
    const assaultDuty=bot===assault;
    let goal:THREE.Vector3,kind:TaskKind="attack";
    if(needsLauncher){
      kind="launcher";const [x,z]=launcherBench(state.team).approach;goal=new THREE.Vector3(x,currentTerrain.heightAt(x,z),z);
    }else if(assaultDuty&&state.fortressHold>0){
      kind="fortress";goal=zoneGoal(enemyTeam,"fortress");
    }else if(recovering||needAmmo){
      kind=recovering?"recover":"resource";goal=repair&&repair.distanceToSquared(bot.position)<supply.distanceToSquared(bot.position)?repair:supply;
    }else if(assaultDuty){
      kind="fortress";goal=zoneGoal(enemyTeam,"fortress");
    }else if(!controlsOutpost(currentMatch,state.team,state.team)||side.outpostArea.progress>0){
      kind="defend";goal=zoneGoal(state.team,state.sentry?"outpost":"central");
    }else if(fortressReady){
      goal=zoneGoal(enemyTeam,state.sentry||identity.number==="04"?"central":"outpost");
    }else if(!controlsOutpost(currentMatch,enemyTeam,state.team,true)){
      goal=zoneGoal(enemyTeam,state.sentry||identity.number==="04"?"central":"outpost");
    }else{
      goal=zoneGoal(enemyTeam,state.sentry?"central":"base");
    }
    // Prefer a nearby own highpoint for local resupply when not recovering.
    // Do not interrupt fortress, launcher installation or technology tasks.
    if(needAmmo&&!recovering&&!needsLauncher&&!assaultDuty&&!state.heavy){
      const highpoint=zoneGoal(state.team,"highpoint");
      if(highpoint.distanceTo(bot.position)<2.5&&highpoint.distanceToSquared(bot.position)<goal.distanceToSquared(bot.position))goal=highpoint;
    }
    if(state.heavy&&state.launcher==="locked"&&!recovering){kind="defend";goal=zoneGoal(state.team,"central");}
    // Finish a detected low-card approach towards an existing highland
    // objective only; the referee still requires the actual ordered contacts.
    const crossing=state.terrain.attempt;
    if(!recovering&&!needAmmo&&!needsLauncher&&!assaultDuty&&crossing?.kind==="highland"){
      const target=zoneGoal(crossing.course.startsWith("red-")?"red":"blue","central");
      if(target.distanceTo(bot.position)<3){kind="crossing";goal=target;}
    }
    const candidates:TaskCandidate<THREE.Vector3>[]=[];
    const offer=(kind:TaskKind,weight:WeightKey,priority:number,urgency:number,target:THREE.Vector3,execute=()=>target,required=false)=>{
      candidates.push({kind,weight,priority,urgency,distance:target.distanceTo(bot.position),execute,required});
    };
    const baseGoal=goal;
    offer(kind,kind==="recover"||kind==="resource"?"resources":kind==="defend"?"defense":kind==="launcher"?"technology":kind==="fortress"?"cooperation":"attack",10,1.1,baseGoal,()=>baseGoal,needsLauncher||recovering||needAmmo||assaultDuty&&state.fortressHold>0);
    if(!needsLauncher&&!recovering&&!needAmmo){
      offer("attack","attack",0,1.15,zoneGoal(enemyTeam,state.sentry?"central":"outpost"));
      offer("defend","defense",0,side.outpostArea.progress>0?1.5:1.0,zoneGoal(state.team,state.sentry?"outpost":"central"));
      if(state.hp<state.maxHp*.85||armed&&state.ammo+reserveAmmo(currentMatch,state)<(state.heavy?6:state.sentry?130:45))
        offer("resource","resources",0,1.2,repair&&repair.distanceToSquared(bot.position)<supply.distanceToSquared(bot.position)?repair:supply);
      const ally=active.filter(r=>r!==bot).sort((a,b)=>a.position.distanceToSquared(bot.position)-b.position.distanceToSquared(bot.position))[0];
      if(ally){const area=zonesAtPosition(ally.position).map(id=>ARENA_ZONES.find(z=>z.id===id)).find(z=>z&&["central","outpost","base"].includes(z.kind));
        offer("support","cooperation",0,1.25,area?zoneGoal(area.team,area.kind==="central"?"outpost":"central"):zoneGoal(enemyTeam,"central"));}
    }
    // Heavy robots use the same referee calls as a player. Finish the
    // current attempt before switching tasks, but do not monopolize late combat.
    let technologyDuty=false;
    if(state.heavy){
      const tech=assemblyStatus(currentMatch,state,bot.position),energy=energyStatus(currentMatch,state,bot.position);
      const next=technologyLevel(currentMatch,state.team)+1 as Difficulty;
      const desired=next===4?2:1;
      if(tech.level!==null){
        offer("technology","technology",20,1.5,zoneGoal(state.team,"assembly"),()=>{
        technologyDuty=true;
        if(recovering&&!tech.pending)cancelAssembly(currentMatch,state.id);
        else{
          const action=[...tech.actions].sort((a,b)=>a.step-b.step)[0];
          if(action)assemblyAction(currentMatch,state.id,bot.position,action.core,action.step,action.angle);
          goal=zoneGoal(state.team,"assembly");
          if(tech.pending||action)goal=bot.position.clone();
        }
        return goal;},true);
      }else if(!recovering&&!needsLauncher&&next<=4&&currentMatch.elapsed>=60*(next-1)&&currentMatch.elapsed<330&&currentMatch.elapsed>=side.tech.retryAt&&
        (energy.carrying>=desired||currentMatch.energyUnits.some(u=>u.team===state.team&&(u.location.kind==="rack"||u.location.kind==="ground")))){
        offer("technology","technology",20,1.35,energy.carrying>=desired?zoneGoal(state.team,"assembly"):supply,()=>{
        technologyDuty=true;
        if(energy.carrying>=desired){
          goal=zoneGoal(state.team,"assembly");
          if(tech.available.includes(next)&&beginAssembly(currentMatch,state.id,bot.position,next))goal=bot.position.clone();
        }else{
          if(energy.pickup)pickupEnergy(currentMatch,state.id,bot.position,energy.pickup);
          const unit=currentMatch.energyUnits.filter(u=>u.team===state.team&&(u.location.kind==="rack"||u.location.kind==="ground")).sort((a,b)=>bot.position.distanceToSquared(new THREE.Vector3(a.location.position.x,a.location.position.y,a.location.position.z))-bot.position.distanceToSquared(new THREE.Vector3(b.location.position.x,b.location.position.y,b.location.position.z)))[0];
          if(unit){
            const p=unit.location.position;
            const candidates:THREE.Vector3[]=[];
            for(const distance of [1.1,.9,1.3])for(let i=0;i<8;i++){
              const x=p.x+distance*Math.cos(i*Math.PI/4),z=p.z+distance*Math.sin(i*Math.PI/4);
              const y=currentTerrain.heightAt(x,z);
              const point=new THREE.Vector3(x,y,z);
              if(Math.abs(y-p.y)>1.4||unit.location.kind==="rack"&&!zonesAtPosition(point).includes(`${state.team}-supply`)||supportedHeight(currentTerrain,x,z,bot.radius,y,.23)===null)continue;
              if(known.some(r=>r.position!==bot.position&&Math.abs(r.position.y-y)<1.15&&Math.hypot(r.position.x-x,r.position.z-z)<r.radius+bot.radius))continue;
              candidates.push(point);
            }
            candidates.sort((a,b)=>a.distanceToSquared(bot.position)-b.distanceToSquared(bot.position));
            goal=candidates[0]??supply;
          }
        }
        return goal;});
      }
    }
    // One available infantry per team handles rune attempts. Do not spend
    // an activation until its actual muzzle has an unobstructed detector.
    const rune=runeStatus(currentMatch,state.team);
    const runeBot=active.find(r=>r!==manualRobot()&&r.object.userData.team===state.team&&groundIdentity(r.object.name)?.number==="04")
      ??active.find(r=>r!==manualRobot()&&r.object.userData.team===state.team&&groundIdentity(r.object.name)?.kind==="infantry");
    let runeDuty=false;
    if(bot===runeBot&&!assaultDuty&&!recovering&&!needAmmo&&state.ammo>=(rune.active?1:5)&&!rune.buff&&(rune.active||rune.available>0)){
      const bank=state.team==="red"?"a":"b";
      const arms=Array.from({length:5},(_,i)=>mechanism!.parts.getObjectByName("rune-arm-"+bank+"-"+i)!);
      const center=new THREE.Vector3();
      for(const arm of arms)center.add(arm.localToWorld(arm.userData.runeDetector.center.clone()));
      center.divideScalar(5);
      const normal=arms[0].userData.runeDetector.normal.clone().transformDirection(arms[0].matrixWorld);
      normal.y=0;normal.normalize();
      const lateral=new THREE.Vector3(-normal.z,0,normal.x);
      const minRing=side.rune.largeWins>=2?7:side.rune.largeWins===1?4:1;
      const shotAt=(indices:readonly number[])=>{
        for(const i of indices){
          const arm=arms[i],point=arm.localToWorld(arm.userData.runeDetector.center.clone());
          if(bot.position.distanceTo(point)>8)continue;
          const shot=previewWeaponAt(bot.object,point);
          if(!shot)continue;
          const target=arenaHitTarget(trace(bot,shot.origin,shot.direction),shot.direction);
          if(target?.type==="rune"&&target.team===state.team&&target.arm===i&&(!rune.large||target.ring>=minRing))return {point:arm.userData.runeDetector.center.clone(),object:arm};
        }
        return null;
      };
      const visible=shotAt(rune.active?rune.lit:[0,1,2,3,4]);
      if(visible){
        offer("rune","technology",30,1.35,bot.position.clone(),()=>{
        if(!rune.active)activateRune(currentMatch,state.id);
        if(canFire(currentMatch,state)){
          const shot=shotAt(runeStatus(currentMatch,state.team).lit);
          if(shot)shotIntents.set(bot,shot);
        }
        runeDuty=true;return bot.position.clone();});
      }else{
        let approach:THREE.Vector3|undefined;
        for(const distance of [3.5,4.5,2.5,5.5]){
          for(const offset of [0,.8,-.8,1.6,-1.6]){
            const p=center.clone().addScaledVector(normal,distance).addScaledVector(lateral,offset);
            p.y=currentTerrain.heightAt(p.x,p.z);
            if(supportedHeight(currentTerrain,p.x,p.z,bot.radius,p.y,.23)===null||p.distanceTo(bot.position)<.3)continue;
            if(known.some(r=>r.position!==bot.position&&Math.abs(r.position.y-p.y)<1.15&&Math.hypot(r.position.x-p.x,r.position.z-p.z)<r.radius+bot.radius))continue;
            approach=p;break;
          }
          if(approach)break;
        }
        if(approach){const target=approach;offer("rune","technology",30,1.35,target,()=>{runeDuty=true;return target;});}
      }
    }
    const chosen=chooseTask(strategy,candidates);
    goal=chosen.task.execute();kind=chosen.task.kind;
    if(state.commandTarget){
      const zone=ARENA_ZONES.find(z=>z.id===state.commandTarget);
      if(zone&&zonesAtPosition(bot.position).includes(zone.id))state.commandTarget=null;
      else if(zone&&!recovering&&!assaultDuty){kind="command";goal=zoneGoal(zone.team,zone.kind);}
    }
    const combat=!technologyDuty&&!runeDuty&&state.launcher!=="test"&&!revival.weak&&!needsLauncher;
    if(!combat&&shotIntents.get(bot)?.combat)shotIntents.delete(bot);
    // Keep assigned objectives, repair, assembly, and explicit commands ahead
    // of local movement. Use only the copied visible threat and legal terrain.
    let maneuver:CombatManeuver|undefined;
    const threat=enemies[0];
    if(combat&&threat&&!assaultDuty&&!recovering&&!needAmmo&&!state.heavy&&["attack","defend","support"].includes(kind)
      &&threat.position.distanceTo(bot.position)<5&&goal.distanceTo(bot.position)<4){
      const phase=Math.floor(currentMatch.elapsed/2.4),sample=aiSample(seed,state.id,phase,5);
      const weights=strategy.weights;
      const cautious=state.hp/state.maxHp<.72||state.powerBuffer<18;
      const evade=sample<(cautious?.85:.30+(weights.defense-weights.attack)*.002);
      if(evade&&state.powerLockUntil<=currentMatch.elapsed){
        const away=bot.position.clone().sub(threat.position);away.y=0;away.normalize();
        const lateral=new THREE.Vector3(-away.z,0,away.x).multiplyScalar(aiSample(seed,state.id,phase,6)<.5?1:-1);
        const preferred=cautious?away:lateral;
        const offsets=[preferred.clone().multiplyScalar(.85).addScaledVector(away,.25),preferred.clone().multiplyScalar(-.75).addScaledVector(away,.5),away.clone().multiplyScalar(.85)];
        let fallback:THREE.Vector3|undefined;
        for(const offset of offsets){
          const candidate=bot.position.clone().add(offset);
          const y=supportedHeight(currentTerrain,candidate.x,candidate.z,bot.radius,bot.position.y,.23);
          if(y===null||known.some(r=>r.position!==bot.position&&Math.abs(r.position.y-y)<1.15&&Math.hypot(r.position.x-candidate.x,r.position.z-candidate.z)<r.radius+bot.radius))continue;
          candidate.y=y;
          fallback??=candidate;
          // A real CAD ray can establish a sheltered destination; it never
          // grants cover damage modifiers or alters the chassis collision.
          const from=candidate.clone().add(new THREE.Vector3(0,bot.height*.7,0)),delta=threat.position.clone().add(new THREE.Vector3(0,.35,0)).sub(from),distance=delta.length();
          const hit=traceArenaShot(radarRay,roots,from,delta.divideScalar(distance),distance,index,bot.object);
          if(hit&&hit.distance<distance-.45&&!arenaHitTarget(hit,delta)){
            let staticCover=false;
            for(let node:THREE.Object3D|null=hit.object;node;node=node.parent)if(node===map||node===mechanism.parts){staticCover=true;break;}
            if(staticCover){goal=candidate;maneuver="cover";break;}
          }
        }
        if(!maneuver&&fallback){goal=fallback;maneuver=cautious?"withdraw":"strafe";}
      }
    }
    const stance=sentryStatus(currentMatch,state);
    if(stance&&stance.cooldown===0){
      const distance=Math.hypot(goal.x-bot.position.x,goal.z-bot.position.z);
      const threat=enemies.some(r=>r.position.distanceTo(bot.position)<5)||reports.some(r=>Math.hypot(r.x-bot.position.x,r.z-bot.position.z)<5);
      const holding=assaultDuty&&distance<1.5;
      const desired:SentryMode=holding||threat&&state.hp<state.maxHp*.35?"defense":distance>.8?"move":threat&&state.ammo>0?"attack":"defense";
      const enhance=stance.remaining[desired]>0&&(desired==="defense"?holding:desired==="attack"?state.heat>=state.heatLimit*.7:assaultDuty&&distance>6);
      if(stance.mode!==desired||enhance&&!stance.enhanced)switchSentry(currentMatch,state.id,desired,enhance);
    }
    // Spin briefly in local engagements, not during long strategic travel.
    // Use the existing own-power buffer and a separate start/stop threshold.
    const motion=motionFor(bot);
    motion.spin=canSpinChassis(currentMatch,state)&&combat&&!recovering&&!needAmmo&&!assaultDuty&&
      state.powerBuffer>(motion.spin?25:45)&&["attack","defend","support"].includes(kind)&&
      !!threat&&threat.position.distanceTo(bot.position)<5&&(!!maneuver||goal.distanceTo(bot.position)<1);
    // Strategy writes a persistent goal; it never moves the chassis.
    setBotGoal(bot,goal,technologyDuty?.055:.22,combat,maneuver);
    taskLog.push({at:currentMatch.elapsed,id:state.id,team:state.team,kind,score:chosen.score,reason:kind==="command"?"指挥目标":strategy.algorithm==="priority"?"规则优先级":chosen.task.required?"必要任务":chosen.task.weight+" × "+chosen.task.urgency+" − 距离成本",target:goal.toArray(),maneuver,ms:performance.now()-decisionAt});
  }
  function setBotGoal(bot:Robot,goal:THREE.Vector3,tolerance:number,combat=false,maneuver?:CombatManeuver){
    const route=botPaths.get(bot);
    if(!route||route.goal.distanceTo(goal)>.5||goal.distanceTo(bot.position)<tolerance&&route.points.length>0){
      botPaths.set(bot,{goal:goal.clone(),points:[],retryAt:0,tolerance,combat,maneuver});
    }else{route.goal.copy(goal);route.tolerance=tolerance;route.combat=combat;route.maneuver=maneuver;}
  }
  function advanceMotion(dt:number){
    if(!match||!terrain||dt<=0)return;
    for(const bot of fieldRobots)if(match.robots.find(r=>r.id===bot.object.name)!.hp>0)defeatedPush.delete(bot);
    for(const bot of fieldRobots){
      const state=match.robots.find(r=>r.id===bot.object.name)!;
      const motion=motionFor(bot),manual=manualRobot()===bot;
      const previousYaw=bot.object.rotation.y;
      const gimbal=bot.object.getObjectByName("gimbal");
      const occupants=fieldRobots.filter(r=>r!==bot&&Math.abs(r.position.y-bot.position.y)<1.15);
      let target:THREE.Vector3|null=null,command:0|1|2=0,strength=1;
      const route=botPaths.get(bot);
      if(manual&&isPlaying(mode)&&!paused){
        const {f,r}=movementIntent(keys,touchMove);
        if(f||r){const n=Math.hypot(f,r),{yaw}=look;strength=n;target=bot.position.clone().add(new THREE.Vector3((-Math.sin(yaw)*f+Math.cos(yaw)*r)/n*10,0,(-Math.cos(yaw)*f-Math.sin(yaw)*r)/n*10));command=boosted()?2:1;}
      }else if(!manual&&match.phase==="running"&&route&&!route.search){
        while(route.points.length&&bot.position.distanceTo(route.points[0])<.04)route.points.shift();
        if(Math.hypot(route.goal.x-bot.position.x,route.goal.z-bot.position.z)>=route.tolerance){target=route.points[0]??route.goal;command=1;}
      }
      const assembly=match.sides[state.team].tech.attempt;
      if(assembly?.robot===state.id&&assembly.pending){target=null;command=0;}
      if(!canSpinChassis(match,state)||manual&&(!isPlaying(mode)||paused)||!manual&&state.powerBuffer<=25)motion.spin=false;
      const spin=!!motion.spin;
      const speed=driveSpeed(match,state,command,spin,strength);
      if(!canDriveRobot(match,state)||match.phase==="finished"){motions.delete(bot);shotIntents.delete(bot);botPaths.delete(bot);continue;}
      const oldX=bot.position.x,oldZ=bot.position.z;
      let traveled=stepChassis(terrain,bot,motion,target,speed,dt,occupants,!manual&&route&&!route.points.length?route.tolerance:undefined,spin);
      if(match.phase==="running"&&state.hp>0&&target&&speed>0&&traveled<1e-5&&motion.speed===0&&
        (spin||Math.abs(angleDelta(motion.yaw,Math.atan2(bot.position.x-target.x,bot.position.z-target.z)))<.2)){
        traveled=clearDefeatedPath(terrain,bot,target,dt,fieldRobots.filter(r=>r!==bot),o=>{
          const r=match!.robots.find(r=>r.id===o.object.name);
          return !!r&&r.hp===0&&!canDriveRobot(match!,r);
        },defeatedPush);
        if(traveled>0)for(const other of fieldRobots)other.object.updateMatrixWorld(true);
      }
      if(!manual&&experiment?.running&&traveled>0)experiment.telemetry?.move(state.id,traveled,route?.maneuver,spin);
      bot.object.rotation.y=motion.yaw;
      // Preserve gun world yaw while the chassis turns underneath it.
      if(gimbal)gimbal.rotation.y+=previousYaw-motion.yaw;
      const yawChange=angleDelta(previousYaw,motion.yaw);
      if(traveled>0||yawChange!==0)
        updateRobotWheels(wheels.get(bot)!,bot.wheelRadius,bot.object.scale.x,bot.position.x-oldX,bot.position.z-oldZ,motion.yaw,yawChange,dt);
      if(!manual&&route&&target&&speed>0&&traveled<.00001&&motion.speed===0&&(spin||Math.abs(angleDelta(motion.yaw,Math.atan2(bot.position.x-target.x,bot.position.z-target.z)))<.2)&&match.elapsed>=route.retryAt){
        route.points=[];route.retryAt=match.elapsed+4;
        route.search=findArenaPath(terrain,bot.position.clone(),route.goal.clone(),bot.radius,.4,botObserved.get(bot)??[]);
      }
      if(traveled||previousYaw!==motion.yaw)bot.object.updateMatrixWorld(true);
    }
  }
  function aimingManual(){
    if(!driving||!manualRobot())return false;
    const g=driving.object.getObjectByName("gimbal"),w=driving.object.getObjectByName("weapon-pitch");
    return !!g&&!!w&&(Math.abs(angleDelta(driving.object.rotation.y+g.rotation.y,look.yaw))>.001||Math.abs(w.rotation.x-look.pitch)>.001);
  }
  function refreshCombat(bot:Robot|undefined,tick:number){
    if(!bot||!match||!mechanism||bot===manualRobot()||!botPaths.get(bot)?.combat)return;
    const state=match.robots.find(r=>r.id===bot.object.name)!;
    const old=shotIntents.get(bot);
    // Never substitute ordinary engagement for a calibration/rune action.
    if(old&&!old.combat)return;
    if(!canFire(match,state)&&state.cooldown<=0){shotIntents.delete(bot);return;}
    const eye=bot.object.getObjectByName("driver-eye")?.getWorldPosition(new THREE.Vector3())??bot.position.clone().add(new THREE.Vector3(0,bot.height,0));
    const roots=shotRoots(),index=shotIndex(),at=match.elapsed;
    const inSight=(point:THREE.Vector3)=>point.distanceToSquared(bot.position)<=144&&
      Math.abs(angleDelta(bot.object.rotation.y+(bot.object.getObjectByName("gimbal")?.rotation.y??0),Math.atan2(eye.x-point.x,eye.z-point.z)))<Math.PI*2/3;
    // Positions are broad-phase culling only. A candidate must be confirmed
    // by actual occlusion rays before it becomes a copied observation.
    const contacts=combatCadence.get(bot)?.shieldContacts;
    if(contacts)for(const [id,until] of contacts)if(until<=at)contacts.delete(id);
    const opponent=guided&&territoryLesson?(bot===territoryLesson.red?territoryLesson.blue:territoryLesson.red):null;
    const near=fieldRobots.filter(r=>(!opponent||r===opponent)&&r.object.userData.team!==state.team&&armorLit.get(r)!==false&&inSight(r.position)&&!contacts?.has(r.object.name))
      .sort((a,b)=>a.position.distanceToSquared(bot.position)-b.position.distanceToSquared(bot.position));
    const candidates:THREE.Vector3[]=[];
    for(const enemy of near.slice(0,2))candidates.push(...visiblePoints(eye,enemy,roots,index,bot.object,true));
    if(!guided)for(const location of ["red","blue"] as const)if(match.sides[location].outpostOwner!==state.team&&match.sides[location].outpost>0)
      for(let i=0;i<3;i++){
        const point=new THREE.Box3().setFromObject(mechanism.parts.getObjectByName(location+"-outpost-armor-"+i)!).getCenter(new THREE.Vector3());
        if(inSight(point))candidates.push(point);
      }
    candidates.sort((a,b)=>a.distanceToSquared(bot.position)-b.distanceToSquared(bot.position));
    for(const point of candidates.slice(0,6)){
      const shot=previewWeaponAt(bot.object,point);if(!shot)continue;
      const hit=trace(bot,shot.origin,shot.direction),target=arenaHitTarget(hit,shot.direction);
      if(!hit||!(target?.type==="outpost"&&match.sides[target.team].outpostOwner!==state.team||target?.type==="robot"&&near.some(r=>r.object.name===target.id)))continue;
      const key=target.type==="robot"?target.id:target.team+"-outpost";
      const same=old?.combat?.target===key?old.combat:undefined;
      const role=groundIdentity(state.id)!.kind;
      let cadence=combatCadence.get(bot);
      if(!cadence){cadence={nextFire:at,remaining:aiBurst(seed,state.id,tick,role)};combatCadence.set(bot,cadence);}
      if(!same)cadence.nextFire=Math.max(cadence.nextFire,at+.10+aiSample(seed,state.id,tick,2)*.12);
      // A sight sample is a snapshot, not live access to enemy transforms.
      // Errors represent synthetic game perception and do not change ballistics.
      const scale=state.heavy?.008:.013;
      shotIntents.set(bot,{point:target.type==="robot"?hit.point.clone():hit.object.worldToLocal(hit.point.clone()),
        object:target.type==="robot"?undefined:hit.object,previous:same&&old?.object===hit.object?old?.previous:undefined,
        combat:{target:key,expiresAt:at+.55,yawError:(aiSample(seed,state.id,tick,3)-.5)*scale,pitchError:(aiSample(seed,state.id,tick,4)-.5)*scale}});
      return;
    }
    if(old?.combat)shotIntents.delete(bot);
  }
  function advanceAiming(dt:number,rates?:{rune:number;red:number;blue:number}){
    if(!match)return;
    for(const bot of fieldRobots){
      const state=match.robots.find(r=>r.id===bot.object.name)!;
      const g=bot.object.getObjectByName("gimbal"),w=bot.object.getObjectByName("weapon-pitch");
      if(!g||!w||!canDriveRobot(match,state)){shotIntents.delete(bot);combatCadence.delete(bot);continue;}
      if(state.hp<=0){shotIntents.delete(bot);combatCadence.delete(bot);}
      const manual=manualRobot()===bot&&isPlaying(mode);
      let intent=shotIntents.get(bot);
      if(intent?.combat&&(!botPaths.get(bot)?.combat||match.elapsed>intent.combat.expiresAt||
        (combatCadence.get(bot)?.shieldContacts?.get(intent.combat.target)??-Infinity)>match.elapsed)){shotIntents.delete(bot);intent=undefined;}
      let desired:{yaw:number;pitch:number}|null=manual?look:null;
      if(!manual&&intent){
        const point=intent.object?intent.object.localToWorld(intent.point.clone()):intent.point.clone();
        const speed=projectileSpeed(state.heavy);
        let aim=previewWeaponAt(bot.object,point,speed);
        if(aim&&intent.object){
          // Predict the currently moving detector from its real rotation
          // axis, or use the observed local-point velocity for a mechanism.
          let rotor:THREE.Object3D|undefined,axis:THREE.Vector3|undefined,rate=0;
          if(mechanism&&rates)for(let node:THREE.Object3D|null=intent.object;node;node=node.parent){
            if(mechanism.banks.includes(node)){rotor=node;axis=mechanism.runeAxis;rate=rates.rune;break;}
            const index=mechanism.rotors.indexOf(node);
            if(index>=0){rotor=node;axis=mechanism.rotorAxis;rate=index===0?rates.red:rates.blue;break;}
          }
          const velocity=intent.previous&&dt>0?point.clone().sub(intent.previous).divideScalar(dt):new THREE.Vector3();
          intent.previous=point.clone();
          const pivot=rotor?.getWorldPosition(new THREE.Vector3()),worldAxis=axis&&rotor?.parent?axis.clone().transformDirection(rotor.parent.matrixWorld):undefined;
          for(let i=0;i<2&&aim;i++){
            const predicted=point.clone();
            if(pivot&&worldAxis)predicted.sub(pivot).applyAxisAngle(worldAxis,rate*aim.flightTime).add(pivot);
            else predicted.addScaledVector(velocity,aim.flightTime);
            aim=previewWeaponAt(bot.object,predicted,speed);
          }
        }
        desired=aim&&intent.combat?{yaw:aim.yaw+intent.combat.yawError,pitch:aim.pitch+intent.combat.pitchError}:aim;
      }
      if(!desired&&!manual&&!intent&&botPaths.get(bot)?.combat&&state.hp>0){
        // Recover the virtual sensor field after a lost target rather than
        // retaining the last world yaw forever. No target or damage is implied.
        const other=guided&&territoryLesson?(bot===territoryLesson.red?territoryLesson.blue:territoryLesson.red):null;
        desired={yaw:other?Math.atan2(bot.position.x-other.position.x,bot.position.z-other.position.z):bot.object.rotation.y+Math.sin(match.elapsed*1.1+aiSample(seed,state.id,0,7)*Math.PI*2)*.65,pitch:0};
      }
      if(!desired)continue;
      const yaw=turnTowards(bot.object.rotation.y+g.rotation.y,desired.yaw,Math.PI*4*dt);
      const pitch=turnTowards(w.rotation.x,desired.pitch,Math.PI*3*dt);
      const shot=aimWeapon(bot.object,yaw,pitch);
      if(!manual&&intent&&shot&&Math.abs(angleDelta(yaw,desired.yaw))<.003&&Math.abs(pitch-desired.pitch)<.003){
        if(!canFire(match,state))continue;
        const cadence=combatCadence.get(bot);
        if(intent.combat&&(!cadence||match.elapsed<cadence.nextFire))continue;
        if(!intent.combat)shotIntents.delete(bot);
        if(shoot(bot,shot.origin,shot.direction)){
          const role=groundIdentity(state.id)!.kind;
          const clock=cadence??{nextFire:match.elapsed,remaining:aiBurst(seed,state.id,simClock.tick,role)};
          clock.remaining--;
          clock.nextFire=match.elapsed+aiFireDelay(seed,state.id,simClock.tick,role,clock.remaining,state.heat/Math.max(1,state.heatLimit));
          if(clock.remaining<=0)clock.remaining=aiBurst(seed,state.id,simClock.tick,role);
          combatCadence.set(bot,clock);
        }
      }
    }
  }
  function sampleHeat(r:Match["robots"][number]){
    if(!basic?.resource||!match)return;
    const history=basic.resource.history;
    history.push({at:match.elapsed,heat:r.heat,limit:r.heatLimit});if(history.length>600)history.shift();
  }
  function shoot(robot:Robot,from:THREE.Vector3,direction:THREE.Vector3){
    if(!match||!map)return false;
    const fired=projectiles.fire(match,robot.object.name,from,direction,robot.object);
    if(fired&&experiment?.running)experiment.telemetry?.shot(match.robots.find(r=>r.id===robot.object.name)!,match.elapsed);
    if(fired&&!experiment?.running){const state=match.robots.find(r=>r.id===robot.object.name);if(state){if(lesson.topic==="resource-heat"&&basic?.red===robot)sampleHeat(state);if(audioVisible(state.team,audioPerspective()))audio.play(state.heavy?"heavy":"light",from);}}
    return fired;
  }
  function interact(pick=true) {
    if(pick&&pickWorld())return;
    if(guided&&!basicInput()){if(lesson.step===10&&!driving&&!lesson.done)takeControl();return;}
    if(basicInput()&&!driving){if(!paused&&!lesson.done&&!lesson.finished)takeControl();return;}
    if (!ready || paused || !terrain || !isPlaying(mode)||experiment?.running) return;
    if (driving) {
      const robot = driving;
      if(observed===robot){clearInput();driving=null;if(basic?.manual&&lesson.topic==="basic-practice"&&lesson.step===4)lesson.step=5;setView("follow");return;}
      if(match&&activeRobot())driveSpeed(match,activeRobot()!,0);
      for (let i = 0; i < 12; i++) {
        const angle = look.yaw + i * Math.PI / 6;
        const distance = robot.radius + PLAYER_RADIUS + .16;
        const x = robot.position.x + Math.cos(angle) * distance, z = robot.position.z + Math.sin(angle) * distance;
        const y = supportedHeight(terrain, x, z, PLAYER_RADIUS, robot.position.y, .48);
        if (y === null || robots.some(other => other !== robot && Math.abs(other.position.y - y) < 1.15
          && Math.hypot(x - other.position.x, z - other.position.z) < PLAYER_RADIUS + other.radius)) continue;
        explorer.set(x, y, z);
        driving = null;
        motions.delete(robot);botPaths.delete(robot);shotIntents.delete(robot);combatCadence.delete(robot);
        break;
      }
    } else {
      const robot = nearby();
      if (robot) {
        audio.stop();driving = robot;observed=null;
        botPaths.delete(robot);shotIntents.delete(robot);combatCadence.delete(robot);motions.delete(robot);
        look = { yaw: robot.object.rotation.y+(robot.object.getObjectByName("gimbal")?.rotation.y??0), pitch: robot.object.getObjectByName("weapon-pitch")?.rotation.x??0 };
      }
    }
    clearInput();
    syncCamera();
    publish();
    invalidate();
  }

  const flightKeys=new Set(["Space","ControlLeft","ControlRight"]);
  const movement = new Set(["KeyW", "KeyA", "KeyS", "KeyD", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "ShiftLeft", "ShiftRight"]);
  function input(key: string, pressed: boolean,at=performance.now()) {
    if ((!movement.has(key)&&!flightKeys.has(key))||experiment?.running||guided&&!basicInput()&&!driving) return;
    const serial=traceEnabled?++qaInputSerial:0,received=performance.now();
    function apply(){
      if(pressed)keys.add(key);else keys.delete(key);
      if(traceEnabled)qaLastKey={serial,key,pressed,at,received,appliedTick:simClock.tick};
    }
    if (!pressed) timedInput(apply,at);
    else if(ready&&!paused&&!countdownEnd){
      if(director.enabled)setView("third");
      if(isPlaying(mode)&&movement.has(key)||mode==="third")timedInput(apply,at);
    }
    invalidate();
  }

  function toggleSpin(){
    const bot=manualRobot(),state=activeRobot();
    if(!bot||!state||!match||paused||!isPlaying(mode)||!canSpinChassis(match,state))return;
    const motion=motionFor(bot);motion.spin=!motion.spin;publish();invalidate();
  }
  function keydown(event: KeyboardEvent) {
    if(ready&&!event.repeat&&!event.metaKey&&!event.ctrlKey&&!event.altKey&&!(event.target instanceof HTMLInputElement||event.target instanceof HTMLTextAreaElement||event.target instanceof HTMLSelectElement)){
      if(event.code==="KeyE"&&guided){event.preventDefault();interact();return;}
      if(event.code==="Escape"&&controlPanel){event.preventDefault();controlPanel=null;clearWorldHover();publish();return;}
      if(event.code==="Escape"&&guided&&!basicInput()){event.preventDefault();if(document.pointerLockElement===canvas)document.exitPointerLock();else exploreWorld();return;}
      if(event.code==="KeyP"&&(!guided||!(lesson.step===10&&!driving)&&!lesson.done)){event.preventDefault();if(paused)resumeLesson();else pause(true);return;}
    }
    if (controlPanel || event.code==="Space"&&event.target instanceof HTMLButtonElement || !ready || paused || event.metaKey || event.ctrlKey&&mode!=="third"&&!(director.enabled&&flightKeys.has(event.code)) || event.altKey || event.target instanceof HTMLInputElement || event.target instanceof HTMLTextAreaElement || event.target instanceof HTMLSelectElement) return;
    if(countdownEnd){if(event.code==="Escape")cancelStart();return;}
    if(event.code==="Escape"&&mode==="third"){clearInput();if(document.pointerLockElement===canvas)document.exitPointerLock();return;}
    if ((movement.has(event.code)||(mode==="third"||director.enabled)&&flightKeys.has(event.code))&&(isPlaying(mode)||mode==="third"||director.enabled)) {
      event.preventDefault();
      if(!event.repeat)input(event.code, true,event.timeStamp);
    } else if (event.code === "Space" && driving && isPlaying(mode)) {event.preventDefault();if(!event.repeat)trigger("space",true);}
    else if (!event.repeat && event.code === "KeyR") toggleSpin();
    else if (!event.repeat && event.code === "KeyB") buy();
    else if (!event.repeat && event.code === "KeyE") interact();
    else if (!event.repeat && event.code === "KeyV") setView(driving?"first":mode==="third"?"all":"third");
    else if (!event.repeat && event.code === "KeyM") setView("all");
  }
  function keyup(event: KeyboardEvent) { if(event.code==="Space")trigger("space",false);input(event.code, false,event.timeStamp); }
  function clearInput() { impactFeedback=null;shotRequested=false;triggers.clear();pendingInput.length=0;keys.clear();moveOwner=null;touchMove=ZERO_MOVE;touchActions.clear();onInputReset(); drag=null;observerPointer=null;lastTime = null; if(manualRobot()){motions.delete(manualRobot()!);if(match&&activeRobot())driveSpeed(match,activeRobot()!,0);} }
  function turn(dx: number, dy: number,at=performance.now()) {
    if (!ready || paused || guided&&!basicInput()&&!driving || (!isPlaying(mode)&&mode!=="third")) return;
    timedInput(()=>{look=turnWithSettings(dx,dy);},at);
    invalidate();
  }
  let drag: { id: number; x: number; y: number; moved: boolean } | null = null;
  let worldPointer:{id:number;x:number;y:number;command:string}|null=null;
  function robotAtPointer(event:PointerEvent){
    if(!map||driving||guided&&!basicInput()||isPlaying(mode)&&atControl())return null;
    const rect=canvas.getBoundingClientRect();
    if(mode==="follow"){camera.position.copy(followRendered);camera.updateMatrixWorld(true);}
    observerRay.setFromCamera(new THREE.Vector2((event.clientX-rect.left)/rect.width*2-1,1-(event.clientY-rect.top)/rect.height*2),camera);
    if(mode==="follow"){camera.position.copy(followDesired);camera.updateMatrixWorld(true);}
    const hit=traceArenaShot(observerRay,shotRoots(),observerRay.ray.origin.clone(),observerRay.ray.direction.clone(),220,prepareShots());
    for(let node=hit?.object;node;node=node.parent??undefined){const robot=fieldRobots.find(r=>r.object===node);if(robot&&allowedObservation(robot))return robot;}
    return null;
  }
  function pointerdown(event: PointerEvent) {
    if(!ready||event.button!==0)return;
    const rect=canvas.getBoundingClientRect(),x=(event.clientX-rect.left)/rect.width*2-1,y=1-(event.clientY-rect.top)/rect.height*2;
    const locked=document.pointerLockElement===canvas;
    if(event.pointerType==="touch")clearWorldHover();
    const command=worldControls?.pick(locked?0:x,locked?0:y);
    if(command){event.preventDefault();event.stopImmediatePropagation();worldPointer={id:event.pointerId,x:event.clientX,y:event.clientY,command:command.id};if(!locked)canvas.setPointerCapture(event.pointerId);invalidate();return;}
    if(paused||countdownEnd||guided&&!basicInput()&&!driving)return;
    if(!isPlaying(mode)&&mode!=="third"||isPlaying(mode)&&!driving&&robotAtPointer(event)){observerPointer={id:event.pointerId,x:event.clientX,y:event.clientY};return;}
    if(event.pointerType==="touch"&&event.clientX<canvas.getBoundingClientRect().left+canvas.clientWidth/2)return;
    if(drag&&drag.id!==event.pointerId)return;
    // An unlocked mouse gesture is for looking or acquiring pointer lock,
    // never firing before the player's intent is known.
    if(locked){
      if(event.pointerType==="mouse")trigger("mouse:"+event.pointerId,true);
      return;
    }
    canvas.focus({ preventScroll: true });
    drag = { id: event.pointerId, x: event.clientX, y: event.clientY, moved: false };
    canvas.setPointerCapture(event.pointerId);
  }
  function pointermove(event: PointerEvent) {
    if(event.pointerType==="mouse"){
      const rect=canvas.getBoundingClientRect();
      hoverPoint={x:(event.clientX-rect.left)/rect.width*2-1,y:1-(event.clientY-rect.top)/rect.height*2};invalidate();
    }
    if(worldPointer?.id===event.pointerId){event.stopImmediatePropagation();return;}
    if(director.enabled&&observerPointer?.id===event.pointerId&&Math.hypot(event.clientX-observerPointer.x,event.clientY-observerPointer.y)>=4){const {x,y}=observerPointer;setView("third");drag={id:event.pointerId,x:event.clientX,y:event.clientY,moved:true};canvas.setPointerCapture(event.pointerId);turn(event.clientX-x,event.clientY-y,event.timeStamp);return;}
    if (document.pointerLockElement === canvas || drag?.id !== event.pointerId) return;
    const dx = event.clientX - drag.x, dy = event.clientY - drag.y;
    if (dx || dy) drag.moved = true;
    turn(dx,dy,event.timeStamp);
    drag.x = event.clientX; drag.y = event.clientY;
  }
  function pointerup(event: PointerEvent) {
    if(worldPointer?.id===event.pointerId){
      const start=worldPointer;worldPointer=null;event.stopImmediatePropagation();invalidate();
      if(event.type==="pointerup"&&Math.hypot(event.clientX-start.x,event.clientY-start.y)<6){
        const rect=canvas.getBoundingClientRect(),locked=document.pointerLockElement===canvas,action=worldControls?.pick(locked?0:(event.clientX-rect.left)/rect.width*2-1,locked?0:1-(event.clientY-rect.top)/rect.height*2);
        if(action?.id===start.command)runWorldCommand(action);
      }
      return;
    }
    trigger("mouse:"+event.pointerId,false);
    trigger("button:"+event.pointerId,false);
    timedInput(()=>touchActions.delete(event.pointerId),event.timeStamp);
    if(moveOwner===event.pointerId){moveOwner=null;timedInput(()=>{touchMove=ZERO_MOVE;},event.timeStamp);invalidate();}
    if(observerPointer?.id===event.pointerId){const start=observerPointer;observerPointer=null;
      if(event.type==="pointerup"&&Math.hypot(event.clientX-start.x,event.clientY-start.y)<5&&!driving&&mode!=="ai-first"&&map){
        const robot=robotAtPointer(event);if(robot)observe(robot.object.name);
      }
    }
    if (drag?.id !== event.pointerId) return;
    const click = !drag.moved && event.type === "pointerup" && event.pointerType === "mouse";
    drag = null;
    if (click && !paused && !controlPanel && canvas.requestPointerLock) {
      try { const result = canvas.requestPointerLock(); if (result) void result.catch(() => {}); } catch { /* drag stays available */ }
    }
  }
  function pause(value: boolean) {
    if(paused===value)return;
    paused = value;if(guided)lesson.paused=value;
    if(!experiment?.running){
      stopSimulation();
      if(!value)resumeSimulation();
      if(countdownEnd){if(value)countdownPausedAt=performance.now();else if(countdownPausedAt){countdownEnd+=performance.now()-countdownPausedAt;countdownPausedAt=0;}}
      if(value)audio.stop();
    }
    clearInput();
    drag = null;observerPointer=null;
    controls.enabled = !value && !director.enabled&&!experiment?.running&&!isPlaying(mode)&&mode!=="ai-first"&&mode!=="third"&&mode!=="detail";
    if (value && document.pointerLockElement === canvas) document.exitPointerLock();
    publish();invalidate();
  }
  function mousemove(event: MouseEvent) {
    if (document.pointerLockElement === canvas) turn(event.movementX,event.movementY,event.timeStamp);
  }
  function visibilityChange(){if(document.hidden){cancelStart();audio.stop();}stopSimulation();clearInput();resumeSimulation();invalidate();queueExperiment();}
  function lockchange() { if (document.pointerLockElement !== canvas) {clearInput();clearWorldHover();}else invalidate(); }

  function wheel(e:WheelEvent){if(paused||!ready)return;if(director.enabled)setView("third");if(mode!=="third")return;e.preventDefault();flightSpeed=THREE.MathUtils.clamp(flightSpeed*Math.exp(-e.deltaY*.002),1,24);publish();invalidate();}
  function orbitStart(){if(director.enabled)stopDirector();publish();}
  controls.addEventListener("start",orbitStart);
  canvas.addEventListener("wheel",wheel,{passive:false});
  controls.addEventListener("change", invalidate);
  const resize = () => {
    const w = Math.max(1, host.clientWidth), h = Math.max(1, host.clientHeight);
    const ratio=pixelRatio();
    if(settings.quality==="auto"||ratio!==nativeRatio){qualityCalibration.reset();nativeRatio=ratio;if(renderer.getPixelRatio()!==ratio)renderer.setPixelRatio(ratio);}
    viewportHeight=h;renderer.setSize(w, h);
    camera.aspect = w / h;
    if(mode==="first"&&atControl()&&!driving)camera.fov=controlFov();
    if (ready && mode !== "first" && mode !== "third" && mode!=="follow"&&mode!=="ai-first" && mode!=="detail" && fieldBounds) {
      controls.target.copy(frameArena(camera, mode, fieldBounds));
      controls.update();
    }
    if(guided&&territoryLesson&&!driving&&lesson.topic!=="practice")frameTeaching();
    camera.updateProjectionMatrix();
    invalidate();
  };
  const observer = new ResizeObserver(resize);
  observer.observe(host);
  resize();
  canvas.addEventListener("pointerdown", pointerdown,true);
  canvas.addEventListener("pointermove", pointermove,true);
  canvas.addEventListener("pointerleave",clearWorldHover);
  canvas.addEventListener("pointerup", pointerup,true);
  canvas.addEventListener("pointercancel", pointerup,true);
  canvas.addEventListener("lostpointercapture", pointerup,true);
  document.addEventListener("mousemove", mousemove);
  document.addEventListener("pointerlockchange", lockchange);
  document.addEventListener("visibilitychange",visibilityChange);
  window.addEventListener("keydown", keydown);
  window.addEventListener("keyup", keyup);
  window.addEventListener("blur", clearInput);
  window.addEventListener("orientationchange",clearInput);
  reducedMotion.addEventListener("change",invalidate);
  window.addEventListener("pointerup", pointerup);
  window.addEventListener("pointercancel", pointerup);
  performance.measure("arena:program",{start:programStarted,end:performance.now()});
  type LoadAsset={url:string;sha256:string;bytes?:number};
  type AssetProgress={phase:"download"|"verify"|"parse"|"done";received:number;total?:number};
  const assetProgress=new Map<string,AssetProgress>();
  let lastProgress=0;
  function reportAssets(force=false){
    if(disposed||abort.signal.aborted)return;
    const now=performance.now();
    if(!force&&now-lastProgress<80)return;
    lastProgress=now;
    const items=[...assetProgress.values()];
    const phase=items.some(item=>item.phase==="download")?"download":items.some(item=>item.phase==="verify")?"verify":"parse";
    const received=items.reduce((sum,item)=>sum+item.received,0);
    const total=items.every(item=>item.total!==undefined)?items.reduce((sum,item)=>sum+item.total!,0):undefined;
    onProgress({phase,received,total});
  }
  const yieldForPaint=()=>new Promise<void>(resolve=>setTimeout(resolve,0));
  async function loadAsset(asset:LoadAsset) {
    const item=assetProgress.get(asset.url)!;
    const label=asset.url.split("/").pop();
    let started=performance.now();
    const response=await fetch(asset.url,{signal:abort.signal});
    if(!response.ok)throw new Error("CAD asset unavailable");
    const encoding=response.headers.get("content-encoding");
    const length=Number(response.headers.get("content-length"));
    item.total=encoding&&encoding!=="identity"?undefined:Number.isSafeInteger(length)&&length>0?length:asset.bytes;
    reportAssets(true);
    const chunks:Uint8Array[]=[];
    if(response.body){
      const reader=response.body.getReader();
      for(;;){
        const {done,value}=await reader.read();
        if(done)break;
        chunks.push(value);item.received+=value.byteLength;
        if(item.total!==undefined&&item.received>item.total)item.total=undefined;
        reportAssets();
      }
    }else{
      const value=new Uint8Array(await response.arrayBuffer());
      chunks.push(value);item.received=value.byteLength;
    }
    if(item.total!==item.received)item.total=undefined;
    const payloadArray=new Uint8Array(item.received);
    let offset=0;
    for(const chunk of chunks){payloadArray.set(chunk,offset);offset+=chunk.byteLength;}
    chunks.length=0;
    performance.measure("arena:download:"+label,{start:started,end:performance.now()});
    item.phase="verify";reportAssets(true);await yieldForPaint();abort.signal.throwIfAborted();
    started=performance.now();
    const payload=payloadArray.buffer;
    const signature = new Uint8Array(payload, 0, 2);
    const bytes = signature[0] === 0x1f && signature[1] === 0x8b
      ? await new Response(new Blob([payload]).stream().pipeThrough(new DecompressionStream("gzip"))).arrayBuffer()
      : payload;
    const digest = await crypto.subtle.digest("SHA-256", bytes);
    const actual = Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, "0")).join("");
    if (actual !== asset.sha256) throw new Error("CAD mesh integrity mismatch");
    performance.measure("arena:verify:"+label,{start:started,end:performance.now()});
    item.phase="parse";reportAssets(true);await yieldForPaint();abort.signal.throwIfAborted();
    started=performance.now();
    const model=(await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).parseAsync(bytes,"")).scene;
    performance.measure("arena:parse:"+label,{start:started,end:performance.now()});
    if(disposed||abort.signal.aborted){disposeObjects(model);throw new DOMException("Cancelled","AbortError");}
    pendingAssets.add(model);item.phase="done";reportAssets(true);
    return model;
  }
  void (async () => {
    const assets=[CAD_MODELS.rmucField,MECHANISM_ASSET,CORE_ASSET,DART_ASSET];
    for(const item of [...assets,...ROBOT_APPEARANCE_ASSETS])assetProgress.set(item.url,{phase:"download",received:0,total:item.bytes});
    reportAssets(true);
    const appearances=Promise.all(ROBOT_APPEARANCE_ASSETS.map(async item=>{
      try{return {number:item.number,asset:await loadAsset(item)};}
      catch(error){
        if(abort.signal.aborted)throw error;
        assetProgress.delete(item.url);reportAssets(true);
        console.warn("Unable to load CAD appearance; using training preview",item.number,error);
        return null;
      }
    }));
    const [[field,parts,coreParts,dartParts],robotAppearances]=await Promise.all([Promise.all(assets.map(loadAsset)),appearances]);
    if(disposed)return;
    onProgress({phase:"terrain"});await yieldForPaint();abort.signal.throwIfAborted();
    let phaseStarted=performance.now();
    const root = new THREE.Group();
    root.add(field);
    root.rotation.x = -Math.PI / 2;
    root.updateMatrixWorld(true);
    const bounds = new THREE.Box3().setFromObject(root);
    const middle = bounds.getCenter(new THREE.Vector3());
    root.position.set(-middle.x, -bounds.min.y, -middle.z);
    root.updateMatrixWorld(true);
    fieldBounds = new THREE.Box3().setFromObject(root);
    controlZ=Math.max(FIELD_HALF_Z,fieldBounds.max.z)+1.15;
    map = root;
    scene.add(root);
    air=createAirSystem(scene,airPadCenters(field));
    coreGeometry=installCoreGeometry(field,coreParts);
    coreGeometry.group.removeFromParent();
    terrain = createArenaTerrain(root);
    performance.measure("arena:terrain",{start:phaseStarted,end:performance.now()});
    const surfaceStarted=performance.now();
    applyArenaSurfaceDetail(root,renderer.capabilities.getMaxAnisotropy());
    performance.measure("arena:surface-detail",{start:surfaceStarted,end:performance.now()});
    const mapStarted=performance.now();
    const mini=document.createElement("canvas");mini.width=560;mini.height=300;
    const ctx=mini.getContext("2d")!;
    const heights=new Float32Array(280*150);
    for(let j=0;j<150;j++)for(let i=0;i<280;i++)
      heights[j*280+i]=terrain.heightAt(FIELD_HALF_X-(i+.5)/10,FIELD_HALF_Z-(j+.5)/10);
    const pixels=ctx.createImageData(560,300);
    // Preserve CAD support-grid precision; delineate measured elevation breaks.
    for(let j=0;j<300;j++)for(let i=0;i<560;i++){
      const x=i>>1,y=j>>1,n=y*280+x,h=heights[n];
      const edge=Number.isFinite(h)&&((i%2===0&&x>0&&Math.abs(h-heights[n-1])>.18)||(j%2===0&&y>0&&Math.abs(h-heights[n-280])>.18));
      const v=Number.isFinite(h)?Math.min(157,Math.round(54+Math.max(0,h)*77))+(edge?35:0):16,k=(j*560+i)*4;
      pixels.data[k]=v;pixels.data[k+1]=v+9;pixels.data[k+2]=v+16;pixels.data[k+3]=255;
    }
    ctx.putImageData(pixels,0,0);mapImage=mini.toDataURL("image/png");
    performance.measure("arena:minimap",{start:mapStarted,end:performance.now()});
    onProgress({phase:"initialize"});await yieldForPaint();abort.signal.throwIfAborted();
    phaseStarted=performance.now();
    field.add(coreGeometry.group);
    field.updateMatrixWorld(true);
    // Ground support uses the static CAD envelope without movable energy units.
    mechanism=installMechanisms(field,parts,dartParts,{scene,texture:softGlowTexture()});
    orientArenaMechanismNormals([coreGeometry.group,mechanism.parts,...mechanism.dartBindings.flatMap(({door,carriage})=>[door.parent!,carriage.parent!])]);
    dartVisual=createDartVisual(scene,mechanism);
    matchTerritoryVisuals=createTerritoryMatchVisuals(scene,terrain);
    const cadAssets=new Map<string,THREE.Group>();
    for(const item of robotAppearances)if(item)cadAssets.set(item.number,item.asset);
    exhibit = addRobotPreviews(map, scene, terrain,cadAssets);
    const installedCadAppearances=exhibit.children.filter(robot=>robot.userData.cadAppearance).length;
    renderer.domElement.dataset.cadInfantryInstances=String(installedCadAppearances);
    robots = exhibit.children.map(object => {
      const group = object as THREE.Group;
      return { object: group, position: group.position, radius: group.userData.radius,
        driveable: group.userData.driveable === true, name: group.userData.name,
        height: group.userData.height ?? 1, wheelRadius: group.userData.wheelRadius ?? .12 };
    });
    for(const team of ["red","blue"] as const){
      const radar=new THREE.Group();radar.name=team+"-radar";
      const tint=team==="red"?0xe25d58:0x56a6e9;
      const body=new THREE.Mesh(new THREE.BoxGeometry(.3,.18,.24),new THREE.MeshStandardMaterial({color:tint,metalness:.4,roughness:.6}));
      radar.add(body);radar.position.copy(radarOrigins[team]);scene.add(radar);
    }
    scene.updateMatrixWorld(true);
    for(const team of ["red","blue"] as const){
      const rotor=mechanism.parts.getObjectByName(team+"-outpost-rotor")!;
      for(let i=0;i<3;i++)bindArmorFrame(mechanism.parts.getObjectByName(team+"-outpost-armor-"+i)!,rotor);
    }
    fieldRobots=robots.filter(r=>!!groundIdentity(r.object.name));
    armorGlow=createArmorGlow(scene,fieldRobots.map(r=>r.object));
    contactShadows=createArenaContactShadows(scene,fieldRobots,terrain.heightAt);
    robotFeedback=createRobotFeedback(scene,fieldRobots.map(r=>r.object));
    for(const robot of fieldRobots){
      const group=new THREE.Group(),team=groundIdentity(robot.object.name)!.team;
      const track=new THREE.Mesh(healthGeometry,healthMaterials.track),fill=new THREE.Mesh(healthGeometry,healthMaterials[team]);
      fill.position.z=.002;group.add(track,fill);scene.add(group);healthBars.set(robot,{group,fill});
    }
    for(const robot of fieldRobots){positions.set(robot.object.name,robot.position);const list:THREE.Object3D[]=[];robot.object.traverse(o=>{if(o.name.startsWith("wheel-"))list.push(o);});wheels.set(robot,list);}
    for(const robot of robots){
      initial.set(robot,{position:robot.position.clone(),yaw:robot.object.rotation.y});
      if(robot.object.userData.area!=="field")continue;
      const plates:THREE.Mesh[]=[],overlays:THREE.Mesh[]=[];
      const list:{object:THREE.Object3D;center:THREE.Vector3}[]=[];
      robot.object.traverse(o=>{
        if(!o.userData.hitPlate||!(o instanceof THREE.Mesh))return;
        o.userData.target={type:"robot",id:robot.object.name};
        o.geometry.computeBoundingBox();
        if(o.userData.armorSurface){plates.push(o);bindArmorFrame(o,robot.object);}
        else overlays.push(o);
        list.push({object:o,center:o.geometry.boundingBox!.getCenter(new THREE.Vector3())});
      });
      for(const overlay of overlays)aliasArmorFrames(overlay,plates);
      armorCenters.set(robot,list);
    }
    match=createMatch(roster(),undefined,undefined,coreGeometry?.energySpawns,coreGeometry?.coreSockets,seed);
    eventFeed.clear();robotFeedback?.clear();taskLog.length=0;match.onDamage=recordDamage;match.onEvent=recordEvent;
    // Three.js raycasting can reject misses against local geometry boxes
    // before testing triangles; important for the large CAD field.
    scene.traverse(object=>{if(object instanceof THREE.Mesh)object.geometry.computeBoundingBox();});
    spawnExplorer();
    worldControls=createWorldControls(scene,controlZ,worldAction);
    for(const robot of robots){
      const r=match.robots.find(r=>r.id===robot.object.name);
      if(r?.heavy)launcherModels.set(r.id,bindLauncherModule(robot.object,benchModules,launcherBench(r.team).pad));
    }
    syncLaunchers();mechanism.applyDart(match);mechanism.setRuneLights(runeLights(match,"red"),runeLights(match,"blue"));
    const moving=new Set<THREE.Object3D>([
      mechanism.parts,coreGeometry.group,...coreGeometry.cores.map(c=>c.object),
      ...mechanism.dartBindings.flatMap(b=>[b.door,b.carriage]),benchModules,...fieldRobots.map(r=>r.object)
    ]);
    prepareShots=createArenaShotPreparer(shotRoots(),moving);
    display=createArenaDisplay(scene,map,exhibit,moving);
    performance.measure("arena:initialize",{start:phaseStarted,end:performance.now()});
    pendingAssets.clear();
    ready = true;
    firstFrameStarted=performance.now();onProgress({phase:"firstFrame"});
    setView("first");
  })().catch(() => {
    abort.abort();
    if (!disposed) onError("三维场地加载失败，请重试");
  });

  const controller:ArenaController = {
    explore:exploreWorld,teach:enterTeaching,command(id){const command=currentCommands.find(c=>c.id===id);if(command)runWorldCommand(command);},territoryCompleted(value){if(territoryCompleted===value)return;territoryCompleted=value;invalidate();},
    radarView(value){if(!activeRobot()&&mode!=="ai-first"){if(radarPerspective!==value)audio.stop();radarPerspective=value;if(value!=="all"){stopDirector();if(mode==="third"||mode==="detail")setView("all");}if(observed&&!allowedObservation(observed)){observed=null;if(mode==="follow")setView("all");}publish();invalidate();}},
    airStop(team){if(!experiment?.running&&match?.phase==="running"&&!activeRobot()&&radarPerspective==="all"){air?.stop(team);publish();invalidate();}},
    radarDouble(){const r=activeRobot();if(match?.phase==="running"&&r)activateRadarDouble(match.radar,r.team,match.elapsed);publish();},
    configureStrategies(value){if(!match||match.phase==="running"||experiment?.running||!validStrategy(value.red)||!validStrategy(value.blue))return false;strategies=structuredClone(value);return true;},
    startExperiment,cancelExperiment,
    configureSeed(value){if(!match||experiment?.running||match.phase==="running"||!Number.isInteger(value)||value<0||value>0xffffffff)return false;seed=value;ordinarySeed=value;reset();return true;},
    director:enabled=>{if(enabled)enableDirector();else{stopDirector();publish();invalidate();}},cancelStart,view: next=>setView(next), observe, takeControl, toggleSpin, interact, move, touchAction, pause, settings:applySettings, start, buy, heal, revive, install, removeLauncher:detachLauncher, pickup, drop, assembly, assemblyStep, cancelAssembly:cancel, fire:trigger, reset:()=>{if(!experiment?.running)reset();},performance:value=>{if(match&&driving)selectInfantryPerformance(match,driving.object.name,value);publish();invalidate();},stance:(mode,enhanced)=>{if(match&&driving)switchSentry(match,driving.object.name,mode,enhanced,true);publish();invalidate();},rune:()=>{if(match&&driving)activateRune(match,driving.object.name);publish();invalidate();},
    sentryControl:value=>{if(match&&driving)selectSentryControl(match,driving.object.name,value);publish();invalidate();},
    sentryMark:kind=>{const r=activeRobot();if(match&&r)markSentry(match,r.id,`${r.team}-${kind}`);publish();invalidate();},
    armorFortify:(x,y)=>{const r=activeRobot();if(match&&r){const c=recommendedArmorCenter(match,r.team);fortifyArmor(match,r.team,{x:x??c.x,y:y??c.y});}publish();invalidate();},
    dartSelect:value=>{const r=activeRobot();if(match&&r)selectDart(match,r.team,value);publish();invalidate();},
    dartOpen:()=>{const r=activeRobot();if(match&&r)openDart(match,r.team);publish();invalidate();},
    dartFire:()=>{const r=activeRobot();if(match&&r)launchDart(match,r.team);publish();invalidate();},
    dispose() {
      disposed = true;stopSimulation();experimentChannel.port1.close();experimentChannel.port2.close();
      abort.abort();
      clearInput();
      cancelAnimationFrame(frame);
      observer.disconnect();
      if (document.pointerLockElement === canvas) document.exitPointerLock();
      canvas.removeEventListener("pointerdown", pointerdown,true);
      canvas.removeEventListener("pointermove", pointermove,true);
      canvas.removeEventListener("pointerleave",clearWorldHover);tooltip.remove();
      canvas.removeEventListener("pointerup", pointerup,true);
      canvas.removeEventListener("pointercancel", pointerup,true);
      canvas.removeEventListener("lostpointercapture", pointerup,true);
      document.removeEventListener("mousemove", mousemove);
      document.removeEventListener("pointerlockchange", lockchange);
      document.removeEventListener("visibilitychange",visibilityChange);
      window.removeEventListener("keydown", keydown);
      window.removeEventListener("keyup", keyup);
      window.removeEventListener("blur", clearInput);
      window.removeEventListener("orientationchange",clearInput);
      reducedMotion.removeEventListener("change",invalidate);
      window.removeEventListener("pointerup", pointerup);
      window.removeEventListener("pointercancel", pointerup);
      countdownEnd=0;audio.dispose();stopDirector();canvas.removeEventListener("wheel",wheel);controls.removeEventListener("start",orbitStart);
      controls.removeEventListener("change", invalidate);
      controls.dispose();
      projectiles.dispose();dartVisual?.dispose();armorGlow?.dispose();contactShadows?.dispose();robotFeedback?.dispose();
      for(const asset of pendingAssets)if(!asset.parent)disposeObjects(asset);
      pendingAssets.clear();
      worldControls?.dispose();territoryVisuals?.dispose();basicVisuals?.dispose();matchTerritoryVisuals?.dispose();
      for(const {group} of healthBars.values())group.removeFromParent();healthGeometry.dispose();for(const material of Object.values(healthMaterials))material.dispose();healthBars.clear();
      display?.dispose();
      disposeObjects(scene);
      for(const old of mechanism?.old??[])disposeObjects(old);
      for(const old of coreGeometry?.old??[])disposeObjects(old);
      environment.dispose();
      qualityCalibration.reset();renderer.dispose();
      renderer.forceContextLoss();
      canvas.remove();
    },
  };
  return controller;
}

function disposeObjects(root: THREE.Object3D) {
  const geometries = new Set<THREE.BufferGeometry>(), materials = new Set<THREE.Material>(), textures = new Set<THREE.Texture>();
  root.traverse(object => {
    if (object instanceof THREE.Mesh) {
      geometries.add(object.geometry);
      if (object instanceof THREE.InstancedMesh) object.dispose();
      for (const material of Array.isArray(object.material) ? object.material : [object.material]) materials.add(material);
    } else if (object instanceof THREE.Sprite) materials.add(object.material);
  });
  for (const material of materials) {
    if (material instanceof THREE.MeshStandardMaterial) {
      for (const texture of [material.map, material.normalMap, material.roughnessMap, material.metalnessMap]) if (texture) textures.add(texture);
    } else if ((material instanceof THREE.SpriteMaterial || material instanceof THREE.MeshBasicMaterial) && material.map) textures.add(material.map);
    material.dispose();
  }
  for (const texture of textures) texture.dispose();
  for (const geometry of geometries) geometry.dispose();
}
