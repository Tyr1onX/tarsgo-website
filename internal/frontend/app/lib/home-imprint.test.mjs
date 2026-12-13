import { brandPlate, loadSeal } from "../components/home-imprint/brand.ts";
import { gunzipSync } from "node:zlib";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { INFANTRY_APPEARANCE_ASSETS } from "./rmuc-infantry-appearance-assets.ts";
import { prepareDrive } from "../components/home-imprint/drive.ts";
import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { Group, Mesh, BoxGeometry, Scene, TextureLoader, Vector2, Vector3 } from "three";
import { footprintOf, leaves } from "../components/home-imprint/studio.ts";

test("opening paints the approved base name", (t) => {
  const labels = [];
  const context = { drawImage() {}, fillRect() {}, fillText(text) { labels.push(text); } };
  globalThis.document = { createElement: () => ({ getContext: () => context }) };
  globalThis.Image = class { set src(url) { this.onload(); } };
  const controller = new AbortController();
  t.after(() => {
    controller.abort();
    delete globalThis.Image;
    delete globalThis.document;
  });
  brandPlate(new Scene(), controller.signal);
  assert.equal(labels[0], "吉林大学吉甲大师双创基地");
});

test("imprint loads the approved seal texture", (t) => {
  const load = t.mock.method(TextureLoader.prototype, "load", () => {});
  loadSeal(() => assert.fail("seal loading failed"));
  const [path] = load.mock.calls[0].arguments;
  const seal = readFileSync(new URL("../../../../public" + path, import.meta.url));
  assert.equal(
    createHash("sha256").update(seal).digest("hex"),
    "bdc275a531368e0889ac51451c3b62590059741b3001742b4ee42fef1b8c38eb",
  );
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

for (const { number, url } of INFANTRY_APPEARANCE_ASSETS) {
  test(`imprint ${number}: CAD wheels follow the lane, stop and rewind without drift`, async () => {
    const bytes = gunzipSync(readFileSync(new URL("../../../../public" + url, import.meta.url)));
    const { scene } = await new GLTFLoader().parseAsync(
      bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.length),
      "",
    );
    const body = new Group();
    body.add(scene);
    const rest = new Map();
    body.updateMatrixWorld();
    scene.traverse((o) => {
      if (o.isMesh) rest.set(o, o.matrixWorld.clone());
    });
    const pose = prepareDrive(body, scene, number);
    const wheels = [1, 2, 3, 4].map((i) => scene.getObjectByName("wheel-" + i));
    pose(8);
    scene.updateMatrixWorld(true);
    for (const [mesh, matrix] of rest) {
      const local = scene.matrixWorld.clone().invert().multiply(mesh.matrixWorld);
      assert.ok(
        local.elements.every((v, i) => Math.abs(v - matrix.elements[i]) < 1e-6),
        mesh.name,
      );
    }
    const state = (t) => {
      pose(t);
      body.updateMatrixWorld(true);
      return wheels.map((w) => w.matrixWorld.toArray());
    };
    const straight = state(13.55);
    assert.deepEqual(state(17.65), state(24));
    assert.deepEqual(state(13.55), straight);
    assert.notDeepEqual(state(14), straight);
    const v = new Vector3();
    for (const w of wheels) {
      const steering = number === "04";
      assert.equal(w.parent.name.startsWith("steer-"), steering);
      const radius = w.userData.rollRadius * scene.scale.x;
      assert.ok(Math.abs(w.userData.rollRadius - (steering ? 0.06 : 0.077)) < 0.0002);
      for (const t of [13.6, 14.5, 15.7, 16.3, 17.3]) {
        pose(t - 0.01);
        const before = w.getWorldPosition(new Vector3());
        const spin = w.rotation.x;
        pose(t + 0.01);
        const displacement = w.getWorldPosition(v).sub(before);
        const rolled = (w.rotation.x - spin) * radius;
        pose(t);
        const heading = w.rotation.y + (steering ? w.parent.rotation.y : 0);
        displacement.applyQuaternion(body.quaternion.clone().invert());
        const forward = displacement.x * Math.sin(heading) + displacement.z * Math.cos(heading);
        assert.ok(Math.abs(rolled - forward) < 0.00005, w.name + " signed travel at " + t);
        if (steering)
          assert.ok(
            Math.abs(displacement.x * Math.cos(heading) - displacement.z * Math.sin(heading)) < 0.00015,
          );
      }
    }
  });
}
