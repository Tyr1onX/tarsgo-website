import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { Group, Mesh, BoxGeometry, Scene, Vector2 } from "three";
import { footprintOf, leaves } from "../components/home-imprint/studio.ts";

test("imprint uses the original approved seal texture", () => {
  const seal = readFileSync(new URL("../../../../public/assets/images/Home/imprint-seal-bdc275a5.png", import.meta.url));
  assert.equal(createHash("sha256").update(seal).digest("hex"), "bdc275a531368e0889ac51451c3b62590059741b3001742b4ee42fef1b8c38eb");
});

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
