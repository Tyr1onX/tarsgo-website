import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import {gunzipSync} from "node:zlib";
import {createHash} from "node:crypto";
import * as T from "three";
import {createCadInfantry,setRobotAppearanceLight} from "./rmuc-infantry-appearance.ts";
import {INFANTRY_APPEARANCE_ASSETS} from "./rmuc-infantry-appearance-assets.ts";

const armorSides=["neg-x","pos-x","neg-z","pos-z"];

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
  assert.ok(blue.userData.width<=size.x+1e-5&&blue.userData.depth<=size.z+1e-5);
  assert.ok(blue.userData.width>.5&&blue.userData.depth>.49);
  assert.equal(blue.getObjectByName("gimbal").children.some(n=>n.name.startsWith("cad-upper-")),true);
  assert.ok(blue.getObjectByName("driver-eye").getWorldPosition(new T.Vector3()).y>=size.y);
  const name=item.number==="03"?"cad-upper-team":"cad-base-team";
  const bi=blue.getObjectByName(name),ri=red.getObjectByName(name);
  assert.equal(bi.geometry,ri.geometry);assert.notEqual(bi.material,ri.material);
  const armor=(robot,side,suffix)=>robot.getObjectByName("cad-base-armor-"+side+"-"+suffix);
  for(const side of armorSides){
   const [direction,axis]=side.split("-");
   const panel=armor(blue,side,"panel"),light=armor(blue,side,"team");
   assert.equal(panel.parent.name,"chassis");
   assert.equal(light.parent,panel.parent);
   assert.ok(panel.geometry.index.count>3000);
   assert.equal(light.geometry.index.count,12);
   const panelCenter=new T.Box3().setFromObject(panel,true).getCenter(new T.Vector3());
   const lightCenter=new T.Box3().setFromObject(light,true).getCenter(new T.Vector3());
   const sign=direction==="pos"?1:-1;
   assert.ok(sign*panelCenter[axis]>.18,side);
   assert.ok(sign*(lightCenter[axis]-panelCenter[axis])>.003,side);
   assert.equal(panel.material.color.getHex(),0x202328);
   assert.equal(panel.material.emissive.getHex(),0);
   assert.equal(light.geometry,armor(red,side,"team").geometry);
   assert.notEqual(light.material,armor(red,side,"team").material);
  }
  const wheel=blue.getObjectByName("wheel-1"),before=wheel.quaternion.clone();
  wheel.rotation.x=.33;assert.ok(before.angleTo(wheel.quaternion)>.3);
  for(const [robot,signal,color,other] of [[red,ri,0xff4147,blue],[blue,bi,0x236aff,red]]){
   for(const active of [true,false,true]){
    setRobotAppearanceLight(robot,active);
    for(const light of [signal,...armorSides.map(side=>armor(robot,side,"team"))]){
     assert.equal(light.material.emissiveIntensity,active?.65:0);
     assert.equal(light.material.color.getHex(),active?color:0x242830);
    }
    for(const side of armorSides)assert.equal(armor(other,side,"team").material.emissiveIntensity,.65);
   }
  }
 }
});
