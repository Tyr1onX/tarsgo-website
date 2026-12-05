import assert from "node:assert/strict";
import test from "node:test";
import * as THREE from "three";
import { createArenaContactShadows, orientArenaMechanismNormals } from "./rmuc-3d-lighting.ts";

test("mechanism normal correction preserves source topology and avoids changing adjacent meshes", () => {
  const corrected=new THREE.Mesh(new THREE.BoxGeometry(),new THREE.MeshStandardMaterial());
  const fixedField=new THREE.Mesh(new THREE.BoxGeometry(),new THREE.MeshStandardMaterial());
  const positions=corrected.geometry.getAttribute("position");
  orientArenaMechanismNormals([corrected]);
  const shader={fragmentShader:"#include <normal_fragment_begin>"};
  corrected.material.onBeforeCompile(shader);
  assert.match(shader.fragmentShader,/dot\(normal, triangleNormal\) < 0\.0/);
  assert.equal(corrected.geometry.getAttribute("position"),positions);
  const plain={fragmentShader:"#include <normal_fragment_begin>"};
  fixedField.material.onBeforeCompile(plain);
  assert.equal(plain.fragmentShader,"#include <normal_fragment_begin>");
});

test("ground contact uses the robot's terrain height and releases the instanced mesh",()=>{
  const scene=new THREE.Scene(),object=new THREE.Group();
  object.position.set(1,.4,-2);
  const shadow=createArenaContactShadows(scene,[{object,position:object.position,radius:.35}],x=>x*.4);
  const mesh=scene.getObjectByName("arena-contact-shadows");
  shadow.update();
  const matrix=new THREE.Matrix4();
  mesh.getMatrixAt(0,matrix);
  assert.ok(Math.abs(matrix.elements[13]-.412)<1e-6);
  assert.ok(matrix.elements[4]<0);
  object.visible=false;
  shadow.update();
  assert.equal(mesh.count,0);
  shadow.dispose();
  assert.equal(mesh.parent,null);
});
