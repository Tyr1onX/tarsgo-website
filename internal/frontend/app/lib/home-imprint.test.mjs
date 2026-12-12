import test from "node:test";
import assert from "node:assert/strict";
import { Group, Mesh, BoxGeometry, Scene, Vector2 } from "three";
import { footprintOf, leaves } from "../components/home-imprint/studio.ts";

test("192 leaves return to the same CAD relief after reversing the automatic shot", () => {
  const scene = new Scene();
  const model = new Group();
  model.add(new Mesh(new BoxGeometry(0.6, 0.35, 0.45)));
  const profile = footprintOf(model);
  assert.equal(profile.length, 192);
  assert.equal(Math.max(...profile), 1);
  const pose = leaves(scene, 9.55, -1.7, {});
  const [mesh] = scene.children;
  assert.equal(mesh.count, 192);
  const pointer = new Vector2();
  pose(4, 1, pointer, profile);
  const relief = mesh.instanceMatrix.array.slice();
  assert.ok(relief.every(Number.isFinite));
  pose(10, 3, pointer, profile);
  assert.equal(mesh.visible, false);
  pose(21, 5, pointer, profile);
  assert.equal(mesh.visible, true);
  assert.notDeepEqual(mesh.instanceMatrix.array, relief);
  pose(4, 1, pointer, profile);
  assert.deepEqual(mesh.instanceMatrix.array, relief);
});
