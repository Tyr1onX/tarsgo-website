import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import {gunzipSync} from "node:zlib";
import {createHash} from "node:crypto";
import * as T from "three";
import {installInfantryAppearance,setRobotAppearanceLight,updateInfantryAppearance} from "./rmuc-infantry-appearance.ts";
import {INFANTRY_APPEARANCE_ASSETS} from "./rmuc-infantry-appearance-assets.ts";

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

test("CAD appearance shares render geometry and does not alter the training rig",()=>{
 function buildRig(){
  const robot=new T.Group();robot.name="blue-2027-infantry-03";robot.userData.radius=.5;
  const ref=new T.Group();ref.name="gimbal";robot.add(ref);
  const plate=new T.Mesh(new T.BoxGeometry(),new T.MeshStandardMaterial());
  plate.userData={hitPlate:true,armorSurface:true};robot.add(plate);
  const oldLight=new T.Mesh(new T.BoxGeometry(),new T.MeshStandardMaterial());
  oldLight.userData={hitPlate:true,armorLed:true};robot.add(oldLight);
  const wheels=[];
  for(const x of [-1,1])for(const z of [-1,1]){
   const wheel=new T.Group();wheel.name="wheel-"+x+"-"+z;wheel.position.set(x*.2,.06,z*.2);robot.add(wheel);wheels.push(wheel);
  }
  return {robot,ref,plate,wheels,oldLight};
 }
 const a=new T.Group();const g=new T.BoxGeometry(.05,.1,.1),m=new T.MeshStandardMaterial();
 const names=["base-frame","upper-team","wheel-1-panel","wheel-2-panel","wheel-3-panel","wheel-4-panel"];
 const positions=[[0,.14,0],[0,.27,0],[-.2,.055,-.2],[-.2,.055,.2],[.2,.055,-.2],[.2,.055,.2]];
 for(let i=0;i<names.length;i++){
  const mesh=new T.Mesh(g,m);mesh.position.set(...positions[i]);mesh.name=names[i];a.add(mesh);
 }
 const blue=buildRig(),red=buildRig();
 installInfantryAppearance(blue.robot,a,"blue");installInfantryAppearance(red.robot,a,"red");
 const bi=blue.robot.getObjectByName("cad-upper-team"),ri=red.robot.getObjectByName("cad-upper-team");
 assert.equal(bi.geometry,ri.geometry);assert.notEqual(bi.material.color.getHex(),ri.material.color.getHex());
 assert.equal(bi.raycast,T.Object3D.prototype.raycast);
 assert.equal(blue.robot.userData.radius,.5);assert.equal(blue.robot.getObjectByName("gimbal"),blue.ref);
 assert.equal(blue.plate.userData.hitPlate,true);assert.equal(blue.plate.raycast,T.Mesh.prototype.raycast);
 const base=blue.robot.getObjectByName("cad-base-frame").parent;
 blue.ref.rotation.y=.44;blue.wheels[0].rotation.x=.33;
 updateInfantryAppearance(blue.robot);
 assert.equal(base.rotation.y,0);assert.equal(bi.parent.rotation.y,.44);
 assert.ok(blue.robot.getObjectByName("cad-wheel-1-panel").parent.quaternion.angleTo(new T.Quaternion())>.3);
 for(const [rig,light,color] of [[red,ri,0xff4147],[blue,bi,0x236aff]]){
  for(const active of [true,false,true,false,true]){
   setRobotAppearanceLight(rig.robot,active);
   assert.equal(light.material.emissiveIntensity,active?.65:0);
   assert.equal(light.material.color.getHex(),active?color:0x242830);
   assert.equal(rig.oldLight.visible,false);
   assert.equal(rig.oldLight.material.emissiveIntensity,0);
  }
 }
});
