import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import {gunzipSync} from "node:zlib";
import {createHash} from "node:crypto";
import * as T from "three";
import {applyArmorNumber} from "./rmuc-armor-appearance.ts";
import {createCadInfantry,setRobotAppearanceLight} from "./rmuc-infantry-appearance.ts";
import {aimWeapon,updateRobotWheels,chassisRadius,createRobotPreview} from "./rmuc-3d-robots.ts";
import {armorHit,bindArmorFrame,traceArenaShot} from "./rmuc-3d-shot.ts";
import {readRobotSight,readRobotView} from "./rmuc-3d-spectator.ts";
import {INFANTRY_APPEARANCE_ASSETS,ROBOT_APPEARANCE_ASSETS} from "./rmuc-infantry-appearance-assets.ts";

const armorSides=["neg-x","pos-x","neg-z","pos-z"];

test("01 and 07 share approved CAD meshes without changing their collision footprints",async()=>{
 const {GLTFLoader}=await import("three/addons/loaders/GLTFLoader.js");
 const assets=new Map();
 for(const item of ROBOT_APPEARANCE_ASSETS){
  const file=fs.readFileSync(new URL("../../../../public"+item.url,import.meta.url));
  const bytes=gunzipSync(file);
  assert.equal(file.length,item.bytes);
  assert.equal(createHash("sha256").update(bytes).digest("hex"),item.sha256);
  assets.set(item.number,(await new GLTFLoader().parseAsync(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength),"")).scene);
 }
 const heavy=createRobotPreview("hero",assets,"red"),sentry=createRobotPreview("sentry",assets,"blue");
 const panel=heavy.getObjectByName("cad-AM02-0"),emitter=heavy.getObjectByName("cad-LI01-emitter");
 assert.equal(panel.geometry,sentry.getObjectByName("cad-AM02-0").geometry);
 assert.equal(emitter.geometry,sentry.getObjectByName("cad-LI01-emitter").geometry);
 assert.notEqual(emitter.material,sentry.getObjectByName("cad-LI01-emitter").material);
 assert.equal(panel.raycast,T.Object3D.prototype.raycast);
 assert.equal(heavy.getObjectByName("armor-panel-0").visible,false);
 const lens=heavy.getObjectByName("cad-AM02-lens-0");
 heavy.updateMatrixWorld(true);
 const normal=new T.Vector3().fromBufferAttribute(lens.geometry.getAttribute("normal"),0).transformDirection(lens.matrixWorld);
 assert.ok(normal.distanceTo(new T.Vector3(0,0,1))<1e-6,"tilted donor fits the upright armor mount");
 setRobotAppearanceLight(heavy,false);
 assert.equal(emitter.material.emissiveIntensity,0);
 assert.equal(heavy.getObjectByName("cad-LI01-housing").material.emissive.getHex(),0);
 assert.equal(sentry.getObjectByName("cad-LI01-emitter").material.emissiveIntensity,.65);
 assert.equal(chassisRadius(heavy),chassisRadius(createRobotPreview("hero")));
 assert.equal(chassisRadius(sentry),chassisRadius(createRobotPreview("sentry")));
 assert.equal(heavy.getObjectByName("cad-wheel-hub"),undefined);
 const hubs=[1,2,3,4].map(i=>sentry.getObjectByName("wheel-"+i).getObjectByName("cad-wheel-hub"));
 assert.ok(hubs.every(hub=>hub.geometry===hubs[0].geometry));
 assert.ok([1,2,3,4].every(i=>sentry.getObjectByName("steer-"+i).getObjectByName("cad-steering-plate")));
});

test("bundled appearances are digest verified and have bounded display geometry",()=>{
 for(const a of INFANTRY_APPEARANCE_ASSETS){
  const f=fs.readFileSync(new URL("../../../../public"+a.url,import.meta.url));
  assert.equal(f.length,a.bytes);
  assert.ok(f.length<2_500_000);
  const bytes=gunzipSync(f);
  assert.equal(createHash("sha256").update(bytes).digest("hex"),a.sha256);
  assert.equal(bytes.readUInt32LE(0),0x46546c67);
  assert.equal(bytes.readUInt32LE(8),bytes.length);
  const d=JSON.parse(bytes.subarray(20,20+bytes.readUInt32LE(12)));
  const triangles=d.meshes.flatMap(m=>m.primitives).reduce((n,p)=>n+d.accessors[p.indices].count/3,0);
  assert.ok(triangles>20_000&&triangles<180_000);
  for(const prefix of ["base-","upper-","wheel-1-","wheel-2-","wheel-3-","wheel-4-"])assert.ok(d.nodes.some(n=>n.name?.startsWith(prefix)),prefix);
 }
});

test("active CAD instances share display geometry and use only CAD-derived game proxies",async()=>{
 const {GLTFLoader}=await import("three/addons/loaders/GLTFLoader.js");
 for(const item of INFANTRY_APPEARANCE_ASSETS){
  const bytes=gunzipSync(fs.readFileSync(new URL("../../../../public"+item.url,import.meta.url)));
  const {scene:asset}=await new GLTFLoader().parseAsync(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength),"");
  const blue=createCadInfantry(asset,"blue"),red=createCadInfantry(asset,"red");
  const ink=new T.MeshBasicMaterial();
  applyArmorNumber(blue,item.number,ink);
  const exterior=blue.getObjectByName(item.number==="03"?"cad-base-exterior-panel":"cad-upper-exterior-panel");
  assert.ok(exterior&&exterior.parent.name===(item.number==="03"?"chassis":"gimbal"));
  const cover=blue.getObjectByName("cad-base-exterior-cover");
  assert.equal(cover?.parent.name,"chassis");
  assert.equal(cover.raycast,T.Object3D.prototype.raycast);
  assert.ok(!blue.getObjectByName("cad-base-exterior-cover-proxy"));
  const source=new T.Box3().setFromObject(asset,true),size=source.getSize(new T.Vector3());
  const bounds=new T.Box3();
  blue.updateMatrixWorld(true);
  blue.traverse(o=>{
   if(o instanceof T.Mesh&&o.visible)bounds.union(new T.Box3().setFromObject(o,true));
   if(o instanceof T.Mesh&&o.visible)assert.equal(o.raycast,T.Object3D.prototype.raycast);
   if(o instanceof T.Mesh&&!o.visible)assert.ok(o.name.startsWith("cad-")&&o.geometry.attributes.position.count<=24);
  });
  const actual=bounds.getSize(new T.Vector3());
  assert.ok(actual.distanceTo(size)<1e-5);
  assert.ok(Math.abs(bounds.min.y)<1e-5);
  assert.ok(chassisRadius(blue)>.26&&chassisRadius(blue)<Math.hypot(size.x,size.z)/2);
  const eye=new T.Vector3(),effect=new T.Vector3(),look=new T.Vector3();
  readRobotView(blue,eye,look);readRobotSight(blue,effect,look);
  assert.ok(eye.distanceTo(blue.getObjectByName("driver-eye").getWorldPosition(new T.Vector3()))<1e-9);
  assert.ok(eye.distanceTo(effect)>.02&&eye.distanceTo(effect)<.04);
  assert.equal(blue.getObjectByName("gimbal").children.some(n=>n.name.startsWith("cad-upper-")),true);
  const name=item.number==="03"?"cad-upper-status-lamp":"cad-base-status-lamp";
  const bi=blue.getObjectByName(name+"-housing"),ri=red.getObjectByName(name+"-housing");
  const be=blue.getObjectByName(name+"-emitter"),re=red.getObjectByName(name+"-emitter");
  assert.equal(bi.material.name,"lamp-housing");
  assert.equal(be.material.name,"status-lamp");
  assert.equal(be.geometry,re.geometry);assert.notEqual(be.material,re.material);
  assert.equal(bi.geometry.index.count+be.geometry.index.count,item.number==="03"?60237:62028);
  assert.ok(new T.Box3().setFromObject(bi,true).containsBox(new T.Box3().setFromObject(be,true)));
  assert.equal(bi.geometry,ri.geometry);assert.notEqual(bi.material,ri.material);
  const armor=(robot,side,suffix)=>robot.getObjectByName("cad-base-armor-"+side+"-"+suffix);
  for(const side of armorSides){
   const [direction,axis]=side.split("-");
   const panel=armor(blue,side,"panel"),light=armor(blue,side,"team");
   assert.equal(panel.parent.name,"chassis");
   assert.equal(light.parent,panel.parent);
   const number=panel.getObjectByName("armor-number-"+item.number);
   assert.ok(number&&number.material===ink);
   assert.equal(number.geometry.attributes.position,panel.geometry.attributes.position);
   assert.equal(number.raycast,T.Object3D.prototype.raycast);
   assert.ok(number.geometry.index.count>0&&number.renderOrder>panel.renderOrder);
   assert.ok(panel.geometry.index.count>3000);
   assert.equal(light.geometry.index.count,12);
   const panelCenter=new T.Box3().setFromObject(panel,true).getCenter(new T.Vector3());
   const lightCenter=new T.Box3().setFromObject(light,true).getCenter(new T.Vector3());
   const sign=direction==="pos"?1:-1;
   assert.ok(sign*panelCenter[axis]>.18,side);
   assert.ok(sign*(lightCenter[axis]-panelCenter[axis])>.003,side);
   assert.equal(panel.material.color.getHex(),0x202328);
   assert.equal(panel.material.emissive.getHex(),0);
   const detector=armor(blue,side,"detector");
   assert.equal(detector.userData.armorVisual,panel);
   assert.ok(detector.geometry.parameters.width>.13&&detector.geometry.parameters.width<.142);
   assert.ok(detector.geometry.parameters.height>.12&&detector.geometry.parameters.height<.132);
   const normal=new T.Vector3(0,0,1).transformDirection(detector.matrixWorld);
   assert.ok(normal[axis]*sign>.9&&Math.abs(normal.y)>.2);
   bindArmorFrame(detector,blue);
   const center=detector.getWorldPosition(new T.Vector3()),start=center.clone().addScaledVector(normal,.4);
   const hit=traceArenaShot(new T.Raycaster(),[blue],start,normal.negate(),.45);
   assert.equal(hit?.object,detector,side);
   const xy=armorHit(hit);
   assert.ok(Math.abs(xy.x-detector.geometry.parameters.width/2)<1e-7);
   assert.ok(Math.abs(xy.y-detector.geometry.parameters.height/2)<1e-7);
   assert.equal(light.geometry,armor(red,side,"team").geometry);
   assert.notEqual(light.material,armor(red,side,"team").material);
  }
  const wheels=[1,2,3,4].map(n=>blue.getObjectByName("wheel-"+n));
  const steers=wheels.map(w=>w.parent).filter(p=>p.name.startsWith("steer-"));
  assert.equal(steers.length,item.number==="04"?4:0);
  const fixedAxles=wheels.map(w=>w.rotation.y);
  const move=(dx,dz,yawChange=0)=>updateRobotWheels(wheels,.12,1,dx,dz,0,yawChange,.025);
  for(let i=0;i<10;i++)move(.04,0);
  assert.ok(wheels.every(w=>Math.abs(w.rotation.x)>.8));
  assert.deepEqual(wheels.map(w=>w.rotation.y),fixedAxles);
  if(steers.length){
   assert.ok(steers.every(s=>s.children.some(m=>m.name.includes("cad-steer"))));
   assert.ok(steers.some(s=>Math.abs(s.rotation.y)>1));
   assert.ok(steers.some(s=>Math.abs(s.rotation.y)<.001));
   const heading=steers.map(s=>s.rotation.y),roll=wheels.map(w=>w.rotation.x);
   move(-.04,0);
   assert.ok(steers.every((s,i)=>Math.abs(s.rotation.y-heading[i])<1e-9));
   for(const [i,w] of wheels.entries())assert.ok(Math.abs(w.rotation.x)<Math.abs(roll[i]));
   move(0,0,.08);
   assert.ok(steers.some((s,i)=>Math.abs(s.rotation.y-heading[i])>.01));
  }
  const tilt=blue.getObjectByName("cad-upper-tilt"),yaw=blue.getObjectByName("gimbal");
  const panel=armor(blue,"pos-x","panel"),lamp=armor(blue,"pos-x","team");
  const camera=blue.getObjectByName("driver-eye"),effectNode=blue.getObjectByName("weapon-muzzle");
  const position=o=>o.getWorldPosition(new T.Vector3());
  assert.equal(camera.parent,tilt);
  assert.equal(effectNode.parent.name,"weapon-pitch");
  const panelHome=position(panel),lampHome=position(lamp),eyeHome=position(camera),effectHome=position(effectNode);
  aimWeapon(blue,.7,.24);
  assert.equal(yaw.rotation.y,.7);
  assert.equal(tilt.rotation.x,.24);
  assert.ok(position(camera).distanceTo(eyeHome)>.015);
  assert.ok(position(effectNode).distanceTo(effectHome)>.015);
  assert.deepEqual(position(panel),panelHome);
  assert.deepEqual(position(lamp),lampHome);
  aimWeapon(blue,0,0);
  assert.equal(tilt.rotation.x,0);
  assert.ok(position(camera).distanceTo(eyeHome)<1e-9);
  for(const [robot,housing,emitter,color,other] of [[red,ri,re,0xff4147,blue],[blue,bi,be,0x236aff,red]]){
   const housingColor=housing.material.color.getHex();
   for(const active of [true,false,true]){
    setRobotAppearanceLight(robot,active);
    assert.equal(housing.material.emissive.getHex(),0);
    assert.equal(housing.material.color.getHex(),housingColor);
    assert.notEqual(housing.material,armor(robot,"pos-x","team").material);
    assert.equal(housing.userData.cadTeamLight,undefined);
    assert.equal(emitter.userData.cadStatusLight,true);
    assert.equal(emitter.material.emissiveIntensity,active?.65:0);
    assert.equal(emitter.material.color.getHex(),active?color:0xdcdfe0);
    for(const light of armorSides.map(side=>armor(robot,side,"team"))){
     assert.equal(light.material.emissiveIntensity,active?.65:0);
     assert.equal(light.material.color.getHex(),active?color:0x242830);
    }
    for(const side of armorSides)assert.equal(armor(other,side,"team").material.emissiveIntensity,.65);
   }
  }
 }
});
