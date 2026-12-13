import assert from "node:assert/strict";
import { test } from "node:test";
import * as THREE from "three";
import { createArenaDisplay, distantIndex } from "./rmuc-3d-display.ts";

function dense() {
  const geo = new THREE.PlaneGeometry(0.12, 0.12, 80, 80);
  geo.deleteAttribute("uv");
  return geo;
}

test("CAD display index preserves source data and only collapses dense untextured surfaces", () => {
  const source = dense();
  const before = source.index.array.slice();
  const proxy = distantIndex(source, 1);
  assert.ok(proxy.index.count > 0 && proxy.index.count < source.index.count);
  assert.equal(proxy.attributes.position, source.attributes.position);
  assert.equal(proxy.attributes.normal, source.attributes.normal);
  assert.equal(proxy.index.count % 3, 0);
  assert.ok(
    proxy.index.array.every((i) => i < source.attributes.position.count),
  );
  assert.deepEqual(source.index.array, before);
  assert.equal(
    distantIndex(new THREE.PlaneGeometry(1, 1, 80, 80), 1),
    undefined,
  );
  assert.equal(distantIndex(new THREE.BoxGeometry(), 1), undefined);
});

test("distance, physical viewport and quality control only the draw, including after errors", () => {
  const scene = new THREE.Scene(),
    field = new THREE.Group(),
    robots = new THREE.Group();
  const source = dense(),
    material = new THREE.MeshStandardMaterial();
  const bot = new THREE.Mesh(source, material),
    plate = bot.clone(),
    transparent = bot.clone();
  plate.userData.hitPlate = true;
  transparent.material = new THREE.MeshStandardMaterial({ transparent: true });
  robots.add(bot, plate, transparent);
  scene.add(field, robots);
  scene.updateMatrixWorld(true);
  const display = createArenaDisplay(scene, field, robots, new Set());
  const camera = new THREE.PerspectiveCamera(60, 1, 0.025, 400);
  let releases = 0;
  camera.position.z = 8;
  try {
    display.prepare(camera, 720, "auto");
    assert.notEqual(bot.geometry, source);
    assert.equal(plate.geometry, source);
    assert.equal(transparent.geometry, source);
    bot.geometry.addEventListener("dispose", () => releases++);
  } finally {
    display.restore();
  }
  assert.equal(bot.geometry, source);
  for (const [height, quality] of [
    [720, "high"],
    [1440, "auto"],
  ]) {
    display.prepare(camera, height, quality);
    assert.equal(bot.geometry, source);
    display.restore();
  }
  camera.position.z = 0.5;
  display.prepare(camera, 720, "low");
  assert.equal(bot.geometry, source);
  display.restore();
  display.dispose();
  assert.equal(releases, 1);
});

test("only immutable matching field meshes batch, preserving placement and raycast sources", () => {
  const scene = new THREE.Scene(),
    field = new THREE.Group(),
    robots = new THREE.Group();
  const geometry = new THREE.BoxGeometry(),
    material = new THREE.MeshStandardMaterial();
  const first = new THREE.Mesh(geometry, material),
    second = first.clone(),
    moving = first.clone();
  const different = new THREE.Mesh(geometry, material.clone());
  field.position.y = 4;
  second.position.x = 8;
  field.add(first, second, moving, different);
  scene.add(field, robots);
  scene.updateMatrixWorld(true);
  const display = createArenaDisplay(scene, field, robots, new Set([moving]));
  const batch = scene.children.find((x) => x.isInstancedMesh);
  assert.equal(batch.count, 2);
  const m = new THREE.Matrix4();
  batch.getMatrixAt(1, m);
  assert.ok(m.equals(second.matrixWorld));
  display.prepare(new THREE.PerspectiveCamera(), 720, "medium");
  assert.deepEqual(
    field.children.map((o) => o.visible),
    [false, false, true, true],
  );
  assert.equal(first.geometry, geometry);
  assert.equal(
    new THREE.Raycaster(
      new THREE.Vector3(0, 4, 2),
      new THREE.Vector3(0, 0, -1),
    ).intersectObject(batch).length,
    0,
  );
  display.restore();
  assert.ok(field.children.every((o) => o.visible));
  display.dispose();
  assert.equal(batch.parent, null);
});
