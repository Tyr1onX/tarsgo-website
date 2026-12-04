import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import { addRobotPreviews, aimWeapon, updateRobotWheels, setArmorLight } from "../app/lib/rmuc-3d-robots.ts";
import { INFANTRY_APPEARANCE_ASSETS } from "../app/lib/rmuc-infantry-appearance-assets.ts";

const $ = id => document.getElementById(id);
const started = performance.now();
const stage = $("stage");
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x0b0e0e);
const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: "high-performance" });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = .99;
stage.prepend(renderer.domElement);
const pmrem = new THREE.PMREMGenerator(renderer), room = new RoomEnvironment();
const environment = pmrem.fromScene(room, .04, .1, 100, { size: 128 });
scene.environment = environment.texture;
scene.environmentIntensity = .58;
room.dispose(); pmrem.dispose();
scene.add(new THREE.HemisphereLight(0xd8e1d9, 0x42413b, .60));
const sun = new THREE.DirectionalLight(0xffe9c8, 2.55); sun.position.set(-6,13,9); scene.add(sun);
const rim = new THREE.DirectionalLight(0xcbdce6,.95); rim.position.set(7,6,-11); scene.add(rim);
const grid = new THREE.GridHelper(8,80,0x48534c,0x303b34); grid.position.y=-.003; scene.add(grid);
const camera = new THREE.OrthographicCamera(-1,1,1,-1,.01,100);
const controls = new OrbitControls(camera,renderer.domElement);
controls.enableDamping=true; controls.minZoom=.25; controls.maxZoom=12;
const assets = new Map(), robots = [], allObjects = [];
const materialState = new Map(), raycaster = new THREE.Raycaster();
const directions = {iso:[1,.75,-1.4],front:[0,0,-1],rear:[0,0,1],left:[-1,0,0],right:[1,0,0],top:[0,1,0.0001]};
let span=2, disposed=false, animation=0, last=performance.now(), firstFrame=0, frames=0, sampled=last, fps=0, elapsed=0;
let selected = [], layout = new Map();
const labelPoint=new THREE.Vector3();

function resize(){
  const w=stage.clientWidth,h=stage.clientHeight,aspect=w/Math.max(h,1);
  renderer.setSize(w,h,false);
  camera.left=-span*aspect/2;camera.right=span*aspect/2;
  camera.top=span/2;camera.bottom=-span/2;camera.updateProjectionMatrix();
}
function visibleBounds(robot){
  const box=new THREE.Box3();
  robot.updateMatrixWorld(true);
  robot.traverse(o=>{if(o.isMesh&&o.visible)box.union(new THREE.Box3().setFromObject(o,true));});
  return box;
}
function setView(){
  const wide=$("model").value==="all";
  span=wide?Math.max(1.45,3.7*stage.clientHeight/Math.max(1,stage.clientWidth)):1.12;
  const view=$("view").value;
  selected.forEach((r,i)=>{
    const offset=(i-(selected.length-1)/2)*.85;
    const base=view==="left"?[0,-offset]:view==="right"?[0,offset]:[view==="rear"?offset:-offset,0];
    layout.set(r.robot,base);
    r.robot.position.set(base[0],r.floor,base[1]);
  });
  resize();
  camera.zoom=1;
  controls.target.set(0,wide?.32:.30,0);
  camera.position.copy(controls.target).add(new THREE.Vector3(...directions[$("view").value]).multiplyScalar(4));
  controls.update();
}
function finish(){
  // Restore gameplay light state before applying the temporary diagnostics.
  for(const {robot} of robots)setArmorLight(robot,$("lamp").checked);
  for(const [mat,state] of materialState){
    if("wireframe" in mat)mat.wireframe=$("mode").value==="wire";
    if("emissiveIntensity" in mat){
      if(!state.lamp)mat.emissiveIntensity=state.emission;
      if($("mode").value==="noemission")mat.emissiveIntensity=0;
    }
  }
}
function choose(){
  selected=robots.filter(r=>r.team===$("team").value&&($("model").value==="all"||r.number===$("model").value));
  for(const r of robots){r.robot.visible=selected.includes(r);r.robot.rotation.y=0;aimWeapon(r.robot,0,0);}
  layout=new Map();
  $("labels").replaceChildren();
  for(const r of selected){
    const el=document.createElement("span");el.textContent=r.number+" · "+r.size.toArray().map(x=>Math.round(x*1000)).join(" × ")+" mm";
    $("labels").append(el);r.label=el;
  }
  elapsed=0;
  finish();setView();
}
function render(now){
  if(disposed)return;
  const dt=Math.min((now-last)/1000,.05); last=now;elapsed+=dt;
  const mode=$("motion").value;
  for(const r of selected){
    const robot=r.robot, oldYaw=robot.rotation.y, oldX=robot.position.x, oldZ=robot.position.z;
    const d=.13*Math.sin(elapsed*2);
    const [baseX,baseZ]=layout.get(robot),alpha=1-Math.exp(-10*dt);
    if(mode!=="stop"){
      const dx=["side","diagonal"].includes(mode)?d:0;
      const dz=mode==="forward"?-d:mode==="back"?d:mode==="diagonal"?-d:0;
      const sin=Math.sin(robot.rotation.y),cos=Math.cos(robot.rotation.y);
      robot.position.x=THREE.MathUtils.lerp(oldX,baseX+dx*cos+dz*sin,alpha);
      robot.position.z=THREE.MathUtils.lerp(oldZ,baseZ-dx*sin+dz*cos,alpha);
    }
    if(mode==="turn")robot.rotation.y+=dt*1.2;
    if(robot.position.x!==oldX||robot.position.z!==oldZ||robot.rotation.y!==oldYaw)
      updateRobotWheels(r.wheels,robot.userData.wheelRadius,robot.scale.x,robot.position.x-oldX,robot.position.z-oldZ,robot.rotation.y,robot.rotation.y-oldYaw,dt);
    if(mode==="gimbal")aimWeapon(robot,robot.rotation.y+Math.sin(elapsed*1.4)*.8,Math.sin(elapsed*1.9)*.25);
    else if(mode!=="stop")aimWeapon(robot,robot.rotation.y,0);
    labelPoint.set(robot.position.x,r.size.y+.075,robot.position.z).project(camera);
    r.label.style.left=((labelPoint.x+1)*stage.clientWidth/2)+"px";
    r.label.style.top=((1-labelPoint.y)*stage.clientHeight/2)+"px";
  }
  controls.update();renderer.render(scene,camera);
  if(!firstFrame)firstFrame=performance.now()-started;
  frames++;
  if(now-sampled>=1000){
    fps=frames*1000/(now-sampled);frames=0;sampled=now;
    $("status").textContent="首帧 "+Math.round(firstFrame)+" ms · "+fps.toFixed(1)+" FPS · "+renderer.info.render.triangles.toLocaleString()+" 三角形";
  }
  animation=requestAnimationFrame(render);
}
function dispose(){
  if(disposed)return;disposed=true;cancelAnimationFrame(animation);observer.disconnect();controls.dispose();
  const geometries=new Set(),materials=new Set(),textures=new Set();
  for(const root of [...allObjects,...assets.values(),scene])root.traverse(o=>{
    if(!o.isMesh&&!o.isLine)return;
    if(o.geometry)geometries.add(o.geometry);
    for(const mat of Array.isArray(o.material)?o.material:[o.material]){
      if(!mat)continue;materials.add(mat);
      for(const v of Object.values(mat))if(v?.isTexture)textures.add(v);
    }
  });
  geometries.forEach(g=>g.dispose());materials.forEach(m=>m.dispose());textures.forEach(t=>t.dispose());
  environment.dispose();renderer.dispose();renderer.forceContextLoss();
}
const observer=new ResizeObserver(resize);observer.observe(stage);
window.addEventListener("pagehide",dispose,{once:true});
const review={get metrics(){return {firstFrame,fps,triangles:renderer.info.render.triangles,geometries:renderer.info.memory.geometries,textures:renderer.info.memory.textures,contextLost:renderer.getContext().isContextLost(),disposed};},get robots(){return robots.map(({number,team,size})=>({number,team,size:size.toArray()}));},dispose};
Object.defineProperty(window,"rmucReview",{value:review});
let down;
renderer.domElement.addEventListener("pointerdown",e=>{down=[e.clientX,e.clientY];});
renderer.domElement.addEventListener("pointerup",e=>{
  if(!down||Math.hypot(e.clientX-down[0],e.clientY-down[1])>5)return;
  const rect=renderer.domElement.getBoundingClientRect();
  raycaster.setFromCamera(new THREE.Vector2((e.clientX-rect.left)/rect.width*2-1,1-(e.clientY-rect.top)/rect.height*2),camera);
  const hits=[];
  // Diagnostic only: game CAD intentionally excludes visual meshes from hit detection.
  for(const r of selected)r.robot.traverse(o=>{
    if(o.isMesh&&o.visible)THREE.Mesh.prototype.raycast.call(o,raycaster,hits);
  });
  const hit=hits.sort((a,b)=>a.distance-b.distance)[0]?.object;
  if(!hit){$("part").textContent="未选中网格";return;}
  const mat=hit.material;
  $("part").textContent=(hit.name||hit.parent?.name||"未命名概念网格")+" · "+(mat.name||mat.type)+" · #"+(mat.color?.getHexString()??"—")+" · 自发光 "+(mat.emissiveIntensity??0).toFixed(2);
});
for(const id of ["model","team"])$(id).addEventListener("change",choose);
$("view").addEventListener("change",setView);$("reset").addEventListener("click",setView);
for(const id of ["lamp","mode"])$(id).addEventListener("change",finish);
$("motion").addEventListener("change",()=>{elapsed=0;});
try{
  await Promise.all(INFANTRY_APPEARANCE_ASSETS.map(async item=>{
    const response=await fetch(item.url);if(!response.ok)throw Error(item.url+" "+response.status);
    const payload=await response.arrayBuffer();
    const bytes=new Uint8Array(payload)[0]===0x1f?await new Response(new Blob([payload]).stream().pipeThrough(new DecompressionStream("gzip"))).arrayBuffer():payload;
    const hash=Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",bytes)),b=>b.toString(16).padStart(2,"0")).join("");
    if(hash!==item.sha256)throw Error("CAD 摘要不一致 "+item.number);
    const {scene:asset}=await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).parseAsync(bytes,"");
    assets.set(item.number,asset);
  }));
  const field=new THREE.Group();
  const exhibit=addRobotPreviews(field,scene,{heightAt:()=>0},assets);
  allObjects.push(exhibit);
  for(const robot of [...exhibit.children]){
    const id=robot.userData.identity;
    if(!id)continue;
    robot.rotation.y=0;robot.position.set(0,0,0);
    const bounds=visibleBounds(robot),size=bounds.getSize(new THREE.Vector3());
    const wheels=[1,2,3,4].map(i=>robot.getObjectByName("wheel-"+i)).filter(Boolean);
    robots.push({robot,number:id.number,team:id.team,size,floor:-bounds.min.y,wheels});
    robot.traverse(o=>{
      if(o.isMesh&&!Array.isArray(o.material)&&!materialState.has(o.material))materialState.set(o.material,{emission:o.material.emissiveIntensity,lamp:!!(o.userData.armorLed||o.userData.cadTeamLight)});
    });
  }
  for(const robot of [...exhibit.children])if(!robot.userData.identity){allObjects.push(robot);robot.removeFromParent();}
  robots.sort((a,b)=>a.number.localeCompare(b.number));
  choose();last=performance.now();animation=requestAnimationFrame(render);
}catch(error){$("error").textContent=String(error);$("status").textContent="加载失败";dispose();throw error;}
