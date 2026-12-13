import * as THREE from "three";
import type { ArenaQuality } from "./rmuc-3d-settings";

// Collapse subpixel CAD details in a separate index buffer. Positions, normals,
// object hierarchy and all physics/raycast geometry remain authoritative.
export function distantIndex(source: THREE.BufferGeometry, scale: number) {
  const p = source.getAttribute("position"),
    index = source.index;
  if (
    !index ||
    index.count < 18000 ||
    source.groups.length ||
    source.attributes.uv ||
    scale <= 0
  )
    return;
  const cell = scale / 0.005;
  const slots = 2 ** Math.ceil(Math.log2(p.count * 2));
  const table = new Int32Array(slots),
    remap = new Uint32Array(p.count);
  for (let i = 0; i < p.count; i++) {
    const x = Math.floor(p.getX(i) * cell),
      y = Math.floor(p.getY(i) * cell),
      z = Math.floor(p.getZ(i) * cell);
    let k =
      (Math.imul(x, 73856093) ^
        Math.imul(y, 19349663) ^
        Math.imul(z, 83492791)) &
      (slots - 1);
    while (table[k]) {
      const j = table[k] - 1;
      if (
        Math.floor(p.getX(j) * cell) === x &&
        Math.floor(p.getY(j) * cell) === y &&
        Math.floor(p.getZ(j) * cell) === z
      )
        break;
      k = (k + 1) & (slots - 1);
    }
    if (!table[k]) table[k] = i + 1;
    remap[i] = table[k] - 1;
  }
  const out = new Uint32Array(index.count);
  let count = 0;
  for (let i = 0; i < index.count; i += 3) {
    const a = remap[index.getX(i)],
      b = remap[index.getX(i + 1)],
      c = remap[index.getX(i + 2)];
    if (a === b || a === c || b === c) continue;
    out[count++] = a;
    out[count++] = b;
    out[count++] = c;
  }
  if (!count || count > index.count * 0.85) return;
  const geo = new THREE.BufferGeometry();
  for (const [key, value] of Object.entries(source.attributes))
    geo.setAttribute(key, value);
  geo.setIndex(
    new THREE.BufferAttribute(
      p.count > 65535
        ? out.slice(0, count)
        : new Uint16Array(out.subarray(0, count)),
      1,
    ),
  );
  geo.boundingBox = source.boundingBox;
  geo.boundingSphere = source.boundingSphere;
  return geo;
}

export function createArenaDisplay(
  scene: THREE.Scene,
  field: THREE.Object3D,
  robots: THREE.Object3D,
  moving: Set<THREE.Object3D>,
) {
  const groups = new Map<string, THREE.Mesh[]>(),
    copies = new Map<THREE.BufferGeometry, THREE.BufferGeometry | undefined>();
  const entries: {
    mesh: THREE.Mesh;
    source: THREE.BufferGeometry;
    far: THREE.BufferGeometry;
    active: boolean;
  }[] = [];
  const originals: THREE.Mesh[] = [],
    batches: THREE.InstancedMesh[] = [];
  function collect(o: THREE.Object3D, fixed: boolean) {
    if (!o.visible) return;
    fixed = fixed && !moving.has(o);
    if (
      o instanceof THREE.Mesh &&
      !(o instanceof THREE.InstancedMesh) &&
      o.material instanceof THREE.MeshStandardMaterial &&
      !o.material.transparent &&
      !o.userData.hitPlate &&
      !o.morphTargetInfluences
    ) {
      const source = o.geometry;
      if (
        fixed &&
        !o.children.length &&
        source.index &&
        source.index.count < 18000
      ) {
        const key = source.id + ":" + o.material.id;
        const group = groups.get(key) ?? [];
        group.push(o);
        groups.set(key, group);
      } else if (source.index && source.index.count >= 18000) {
        if (!source.boundingSphere) source.computeBoundingSphere();
        if (!copies.has(source))
          copies.set(
            source,
            distantIndex(source, o.matrixWorld.getMaxScaleOnAxis()),
          );
        const far = copies.get(source);
        if (far) entries.push({ mesh: o, source, far, active: false });
      }
    }
    for (const child of o.children) collect(child, fixed);
  }
  collect(field, true);
  collect(robots, false);
  for (const list of groups.values()) {
    if (list.length < 2) continue;
    const first = list[0],
      batch = new THREE.InstancedMesh(
        first.geometry,
        first.material,
        list.length,
      );
    list.forEach((o, i) => batch.setMatrixAt(i, o.matrixWorld));
    batch.raycast = () => {};
    batch.computeBoundingSphere();
    scene.add(batch);
    batches.push(batch);
    originals.push(...list);
  }
  const sphere = new THREE.Sphere();
  return {
    prepare(
      camera: THREE.PerspectiveCamera,
      height: number,
      quality: ArenaQuality,
    ) {
      for (const o of originals) o.visible = false;
      const threshold =
        (0.005 * height * camera.projectionMatrix.elements[5] * 0.5) /
        (quality === "high" ? 0.32 : quality === "low" ? 1 : 0.65);
      for (const e of entries) {
        sphere.copy(e.source.boundingSphere!).applyMatrix4(e.mesh.matrixWorld);
        e.active =
          camera.position.distanceTo(sphere.center) - sphere.radius >
          threshold * (e.active ? 0.92 : 1.08);
        if (e.active) e.mesh.geometry = e.far;
      }
    },
    restore() {
      for (const o of originals) o.visible = true;
      for (const e of entries) if (e.active) e.mesh.geometry = e.source;
    },
    dispose() {
      for (const batch of batches) {
        batch.removeFromParent();
        batch.dispose();
      }
      for (const geo of copies.values()) geo?.dispose();
    },
  };
}
