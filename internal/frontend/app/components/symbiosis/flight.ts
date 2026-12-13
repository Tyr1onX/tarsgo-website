import * as T from "three";
import { metal } from "./metal";
const pi = Math.PI,
  sin = Math.sin,
  cos = Math.cos;
const smooth = (x: number, a: number, b: number) =>
  T.MathUtils.smoothstep(x, a, b);
export function flight(
  canvas: HTMLCanvasElement,
  state: { index: number; paused: boolean; reset: number },
  pick: (i: number) => void,
) {
  const renderer = new T.WebGLRenderer({
    canvas,
    antialias: true,
    alpha: true,
    powerPreference: "high-performance",
  });
  renderer.toneMapping = T.ACESFilmicToneMapping;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = T.PCFShadowMap;
  const scene = new T.Scene(),
    camera = new T.PerspectiveCamera(36, 1, 0.12, 90);
  const key = new T.DirectionalLight(0xffe0ae, 3.4),
    rim = new T.DirectionalLight(0x97eeff, 2.6);
  key.position.set(-4, 7, 6);
  rim.position.set(3, 2, -3);
  key.castShadow = true;
  key.shadow.mapSize.setScalar(1024);
  key.shadow.normalBias = 0.009;
  scene.add(key, rim, new T.HemisphereLight(0xfff6df, 0x204153, 1.1));
  const brass = metal(0xe0a45b),
    jade = metal(0x155252),
    black = metal(0x142527),
    nickel = metal(0x9ba7a0),
    copper = metal(0xb5552b),
    gold = metal(0xffdc89, 0.23),
    glass = metal(0x057881, 0.15);
  const root = new T.Group();
  function joint(parent: T.Object3D, x = 0, y = 0, z = 0) {
    const o = new T.Group();
    parent.add(o);
    o.position.set(x, y, z);
    return o;
  }
  type Part = { node: T.Object3D; id: number };
  const bins = new Map<
    string,
    { geo: T.BufferGeometry; mat: T.Material; parts: Part[] }
  >();
  function part(
    parent: T.Object3D,
    id: number,
    geo: T.BufferGeometry,
    mat: T.Material,
    x = 0,
    y = 0,
    z = 0,
    w = 1,
    h = 1,
    d = 1,
  ) {
    const k = geo.uuid + mat.uuid;
    if (!bins.has(k)) bins.set(k, { geo, mat, parts: [] });
    const node = joint(parent, x, y, z);
    node.scale.set(w, h, d);
    bins.get(k)!.parts.push({ node, id });
    return node;
  }
  const pin = new T.CylinderGeometry(1, 1, 1, 48).rotateX(pi / 2);
  const bead = new T.SphereGeometry(1, 40, 24);
  const rimGeo = new T.TorusGeometry(1, 0.073, 8, 56);
  const shaft = new T.CylinderGeometry(1, 1, 1, 16);
  function plate(shape: T.Shape, thick: number, b = 0.008) {
    return new T.ExtrudeGeometry(shape, {
      depth: thick,
      bevelThickness: b,
      bevelSize: b,
      bevelSegments: 3,
      curveSegments: 18,
    }).translate(0, 0, -thick / 2);
  }
  function bolt(
    parent: T.Object3D,
    id: number,
    x: number,
    y: number,
    z: number,
    r: number,
  ) {
    part(parent, id, pin, black, x, y, z, r, r, 0.058);
    part(parent, id, rimGeo, brass, x, y, z + 0.028, r, r, r);
    part(parent, id, pin, nickel, x, y, z + 0.037, r * 0.61, r * 0.61, 0.028);
    part(
      parent,
      id,
      shaft,
      black,
      x,
      y,
      z + 0.051,
      0.006,
      r * 0.9,
      0.006,
    ).rotation.z = x * 31 + y;
  }
  // A pierced, tapered flight feather with a rolled leading edge and inset enamel.
  const blade = new T.Shape();
  blade.moveTo(-0.045, -0.052);
  blade.bezierCurveTo(0.44, -0.39, 1.76, -0.38, 2.68, 0.24);
  blade.bezierCurveTo(1.46, -0.036, 0.54, 0.26, -0.045, 0.052);
  blade.closePath();
  const hole = new T.Path();
  hole.moveTo(0.32, -0.037);
  hole.bezierCurveTo(0.75, 0.053, 1.5, -0.025, 2.23, 0.119);
  hole.bezierCurveTo(1.54, -0.154, 0.8, -0.229, 0.32, -0.037);
  blade.holes.push(hole);
  const vane = plate(blade, 0.04);
  const inset = new T.Shape();
  inset.moveTo(0.25, -0.082);
  inset.bezierCurveTo(0.78, -0.27, 1.43, -0.148, 2.29, 0.117);
  inset.bezierCurveTo(1.53, -0.224, 0.71, -0.34, 0.25, -0.082);
  const enamel = plate(inset, 0.012, 0.003);
  function tube(points: number[][], r: number) {
    return new T.TubeGeometry(
      new T.CatmullRomCurve3(points.map(([x, y, z]) => new T.Vector3(x, y, z))),
      40,
      r,
      8,
    );
  }
  const trim = tube(
    [
      [0.09, 0.083, 0.028],
      [0.56, 0.135, 0.028],
      [1.45, 0.119, 0.028],
      [2.09, 0.157, 0.028],
      [2.64, 0.233, 0.028],
    ],
    0.009,
  );
  const spine = new T.Shape();
  spine.moveTo(0, 1.72);
  spine.bezierCurveTo(0.98, 1.21, 0.48, -0.81, 0, -1.91);
  spine.bezierCurveTo(-0.48, -0.81, -0.98, 1.21, 0, 1.72);
  const chassis = plate(spine, 0.27, 0.035);
  part(root, 0, chassis, black, 0, 0, -0.22);
  const bridge = tube(
    [
      [0, 1.67, 0],
      [0.45, 1.21, 0],
      [0.48, 0.54, 0],
      [0.32, -0.55, 0],
      [0, -1.85, 0],
    ],
    0.052,
  );
  const wire = tube(
    [
      [0, 1.56, 0],
      [0.37, 1.19, 0.08],
      [0.36, 0.4, 0.09],
      [0.28, -0.49, 0.07],
      [0, -1.75, 0],
    ],
    0.023,
  );
  const axisY = new T.Vector3(0, 1, 0),
    direction = new T.Vector3();
  const turns: ((t: number, u: number, optical: number) => void)[] = [];
  const focus = [0, 0, 0, 0, 0];
  const reed = tube(
    [
      [0.15, -0.06, 0.04],
      [0.6, -0.062, 0.041],
      [1.17, -0.074, 0.042],
      [1.7, -0.011, 0.04],
      [2.12, 0.095, 0.038],
    ],
    0.011,
  );
  const drum = joint(root, 0, -0.08, 0.08);
  part(drum, 1, shaft, nickel, 0, 0, 0, 0.064, 2.42, 0.064);
  for (let i = 0; i < 23; i++) {
    const y = 0.54 - i * 0.061;
    part(
      drum,
      1,
      shaft,
      i % 6 === 0 ? gold : copper,
      0,
      y,
      0,
      0.144,
      0.051,
      0.144,
    );
  }
  for (let side of [-1, 1]) {
    const half = joint(root);
    half.scale.x = side;
    part(half, 0, bridge, brass);
    part(half, 4, wire, gold, 0, 0, 0.22);
    part(half, 4, wire, copper, 0.045, 0, 0.18);
    for (let i = 0; i < 13; i++) {
      const f = i / 12,
        x = 0.445 - 0.18 * f + 0.06 * sin(f * pi),
        y = 0.96 - 1.92 * f,
        z = 0.025 - i * 0.009;
      const pivot = joint(half, x, y, z);
      const span = 0.84 + 0.49 * sin(pi * f + 0.46) - 0.18 * f;
      const wing = joint(pivot);
      wing.scale.set(span, 0.93, 1);
      part(wing, 0, vane, i % 4 === 0 ? brass : jade);
      part(wing, 0, enamel, i % 4 === 0 ? black : brass, 0, 0, 0.033);
      part(wing, 0, trim, gold);
      part(wing, 0, reed, nickel);
      for (let j = 0; j < 8; j++) {
        const px = 0.41 + j * 0.171;
        part(
          wing,
          0,
          shaft,
          brass,
          px,
          0.028 - 0.052 * sin(0.52 * j),
          0.011,
          0.006,
          0.153 - 0.008 * j,
          0.006,
        ).rotation.z = -0.65;
      }
      bolt(wing, 0, 0.135, 0, 0.05, 0.066);
      part(half, 0, pin, brass, x, y, 0, 0.072, 0.072, 0.4);
      bolt(half, 0, x, y, 0.22, 0.063);
      const follower = part(half, 1, shaft, nickel, 0, 0, 0, 0.018, 1, 0.018);
      const crank = joint(half, 0, y, 0.078);
      part(crank, 1, pin, copper, 0, 0, 0, 0.044, 0.044, 0.09);
      const rod = part(half, 1, shaft, brass, 0, 0, 0, 0.026, 1, 0.026);
      function link(o: T.Object3D, a: T.Vector3, b: T.Vector3) {
        o.position.lerpVectors(a, b, 0.5);
        o.scale.y = a.distanceTo(b);
        o.quaternion.setFromUnitVectors(
          axisY,
          direction.subVectors(b, a).normalize(),
        );
      }
      const stop = new T.Vector3(x, y, 0.116);
      const driver = part(
        pivot,
        1,
        pin,
        brass,
        0.135,
        0,
        0.095,
        0.026,
        0.026,
        0.19,
      );
      const tip = new T.Vector3();
      turns.push((t, u) => {
        const phase = t - i * 0.34;
        crank.position.set(
          0.117 * cos(phase) * side,
          y,
          0.08 + 0.117 * sin(phase),
        );
        const lift = smooth(u, f * 0.32, 0.68 + f * 0.32);
        const angle =
          -1.18 +
          0.95 * f +
          lift * (1.77 - 2.48 * f) +
          0.094 * cos(phase) +
          focus[0] * 0.09 * (1 - 2 * f);
        pivot.rotation.z = angle;
        pivot.rotation.y = 0.22 * sin(phase * 0.83) + 0.14 * f;
        wing.rotation.x = 0.29 + 0.28 * sin(phase) + focus[0] * 0.36;
        tip
          .copy(driver.position)
          .applyQuaternion(pivot.quaternion)
          .add(pivot.position);
        link(follower, crank.position, tip);
        link(rod, crank.position, stop);
      });
    }
  }
  // Optical carriage, paired shutters and a curved objective.
  const eye = joint(root, 0, 1.04, 0.27);
  for (const [r, z, mat] of [
    [0.394, 0, brass],
    [0.367, 0.08, black],
    [0.32, 0.14, nickel],
    [0.298, 0.18, black],
  ] as const)
    part(eye, 2, pin, mat, 0, 0, z, r, r, 0.14);
  const lens = part(eye, 2, bead, glass, 0, 0, 0.236, 0.263, 0.263, 0.123);
  part(eye, 2, rimGeo, gold, 0, 0, 0.244, 0.271, 0.271, 0.17);
  const collar = new T.LatheGeometry(
    [
      new T.Vector2(0.27, 0.22),
      new T.Vector2(0.324, 0.22),
      new T.Vector2(0.324, 0.448),
      new T.Vector2(0.316, 0.46),
      new T.Vector2(0.276, 0.46),
      new T.Vector2(0.27, 0.45),
      new T.Vector2(0.27, 0.22),
    ],
    96,
  ).rotateX(pi / 2);
  part(eye, 2, collar, black);
  part(eye, 2, rimGeo, brass, 0, 0, 0.46, 0.293, 0.293, 0.12);
  for (let j = 0; j < 60; j++) {
    const a = (j * pi) / 30;
    part(
      eye,
      2,
      pin,
      j % 5 ? jade : brass,
      0.326 * cos(a),
      0.326 * sin(a),
      0.34,
      0.009,
      0.009,
      0.18,
    );
    if (j % 10 === 0) bolt(eye, 2, 0.3 * cos(a), 0.3 * sin(a), 0.457, 0.021);
  }
  const leaf = new T.Shape();
  leaf.moveTo(0, 0);
  leaf.quadraticCurveTo(0.03, 0.21, 0.28, 0.24);
  leaf.quadraticCurveTo(0.12, 0.07, 0, 0);
  const iris = plate(leaf, 0.004, 0.002);
  for (let i = 0; i < 9; i++) {
    const a = (i * pi * 2) / 9;
    const shutter = part(
      eye,
      2,
      iris,
      i % 3 ? black : jade,
      0.283 * cos(a),
      0.283 * sin(a),
      0.38 + i * 0.006,
    );
    turns.push((_, u, optical) => {
      shutter.rotation.z =
        a + 2.36 - 0.29 * u - 0.135 * optical - focus[2] * 0.09;
    });
  }
  // Slotted governor and counterweighted pallet.
  const bearing = part(root, 3, pin, black, 0, -0.99, 0.16, 0.097, 0.097, 0.56);
  const wheel = joint(root, 0, -0.99, 0.31);
  part(wheel, 3, rimGeo, brass, 0, 0, 0, 0.337, 0.337, 0.48);
  for (let i = 0; i < 30; i++) {
    const a = (i * pi) / 15;
    const tooth = part(
      wheel,
      3,
      shaft,
      gold,
      0.355 * sin(a),
      0.355 * cos(a),
      0,
      0.022,
      0.073,
      0.027,
    );
    tooth.rotation.z = -a;
    if (i % 5 === 0)
      part(
        wheel,
        3,
        shaft,
        brass,
        0.17 * sin(a),
        0.17 * cos(a),
        0,
        0.024,
        0.32,
        0.026,
      ).rotation.z = -a;
  }
  bolt(wheel, 3, 0, 0, 0.045, 0.094);
  const fork = new T.Shape();
  fork.moveTo(0.04, -0.01);
  fork.bezierCurveTo(0.12, -0.09, 0.22, -0.086, 0.295, -0.034);
  fork.lineTo(0.286, -0.067);
  fork.bezierCurveTo(0.21, -0.135, 0.1, -0.12, 0.04, -0.01);
  const fillet = plate(fork, 0.018, 0.004);
  for (let i = 0; i < 6; i++)
    part(wheel, 3, fillet, jade, 0, 0, 0.025).rotation.z = (i * pi) / 3;
  const lever = joint(root, 0, -0.58, 0.39);
  part(lever, 3, shaft, nickel, 0, -0.113, 0, 0.034, 0.34, 0.034);
  part(lever, 3, bead, copper, 0, -0.28, 0, 0.08, 0.08, 0.048);
  bolt(lever, 3, 0, 0, 0.03, 0.056);
  for (let i = 0; i < 6; i++) {
    const shuttle = joint(root, 0, 0.42 - i * 0.17, 0.34);
    part(shuttle, 4, shaft, jade, 0, 0, 0, 0.037, 0.135, 0.037).rotation.z =
      pi / 2;
    for (const dir of [-1, 1])
      part(
        shuttle,
        4,
        shaft,
        brass,
        0.057 * dir,
        0,
        0,
        0.042,
        0.012,
        0.042,
      ).rotation.z = pi / 2;
    const band = part(
      root,
      4,
      shaft,
      gold,
      0,
      0.42 - i * 0.17,
      0.344,
      0.013,
      0.72,
      0.013,
    );
    band.rotation.z = pi / 2;
    for (const s of [-1, 1])
      bolt(root, 4, 0.35 * s, 0.42 - i * 0.17, 0.344, 0.033);
    turns.push((t, u) => {
      shuttle.position.x = (0.19 + 0.071 * focus[4]) * sin(t - i * 0.67) * u;
      band.position.z = shuttle.position.z = 0.344;
    });
  }
  // Three does not support reflected instance transforms. Bake the reflection
  // into the left-hand stock and restore a right-handed instance matrix.
  const reflected = new T.Matrix4();
  const mirror = new T.Matrix4().makeScale(-1, 1, 1);
  root.updateMatrixWorld(true);
  const batches = Array.from(bins.values()).flatMap(
    ({ geo, mat, parts: all }) =>
      [false, true].flatMap((left) => {
        const parts = all.filter(
          ({ node }) => node.matrixWorld.determinant() < 0 === left,
        );
        if (!parts.length) return [];
        if (left) {
          geo = geo.clone().applyMatrix4(mirror);
          // Reflection reverses winding. Preserve the outward face for lighting and shadows.
          if (!geo.index)
            geo.setIndex(
              Array.from(
                { length: geo.attributes.position.count },
                (_, i) => i,
              ),
            );
          const idx = geo.index!;
          for (let j = 0; j < idx.count; j += 3) {
            const v = idx.getX(j);
            idx.setX(j, idx.getX(j + 2));
            idx.setX(j + 2, v);
          }
        }
        const mesh = new T.InstancedMesh(geo, mat, parts.length);
        mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
        mesh.frustumCulled = false;
        mesh.castShadow = mesh.receiveShadow = true;
        mesh.boundingSphere = new T.Sphere(new T.Vector3(), 6);
        scene.add(mesh);
        return [{ mesh, parts, left }];
      }),
  );
  const ray = new T.Raycaster();
  function hit(e: MouseEvent) {
    const rect = canvas.getBoundingClientRect();
    ray.setFromCamera(
      new T.Vector2(
        ((e.clientX - rect.left) / rect.width) * 2 - 1,
        1 - ((e.clientY - rect.top) / rect.height) * 2,
      ),
      camera,
    );
    const result = ray.intersectObjects(
      batches.map((b) => b.mesh),
      false,
    )[0];
    const b = batches.find((b) => b.mesh === result?.object);
    pick(b?.parts[result?.instanceId ?? 0].id ?? -1);
  }
  canvas.addEventListener("click", hit);
  let w = 1,
    h = 1,
    quality = 1.55;
  function size() {
    w = Math.max(canvas.clientWidth, 1);
    h = Math.max(canvas.clientHeight, 1);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    renderer.setPixelRatio(
      Math.min(devicePixelRatio, quality, Math.sqrt(3300000 / (w * h))),
    );
    renderer.setSize(w, h, false);
  }
  let dirty = true,
    settled = 0,
    selected = -1;
  const observer = new ResizeObserver(() => {
    size();
    dirty = true;
  });
  observer.observe(canvas);
  size();
  let time = 0,
    last = 0,
    frame = 0,
    elapsed = 0,
    count = 0,
    reset = 0;
  const look = new T.Vector3(),
    destination = new T.Vector3(),
    point = new T.Vector3();
  const views = [
    [1.33, 0.54, 4.3],
    [0.04, 0, 3.15],
    [0, 1.04, 2.56],
    [0, -0.96, 2.8],
    [0.27, -0.08, 3.35],
  ];
  function render(now: number) {
    const interval = last ? (now - last) / 1000 : 0;
    last = now;
    const dt = Math.min(0.08, interval);
    if (reset !== state.reset) {
      time = 0;
      reset = state.reset;
    }
    if (!state.paused) time += dt;
    if (selected !== state.index || !state.paused || dirty) {
      settled = 0;
      selected = state.index;
      dirty = false;
    } else settled += dt;
    if (settled > 2.6) {
      frame = requestAnimationFrame(render);
      return;
    }
    const u = smooth(time, 2, 13),
      // The iris sets the governor travel. Its integrated speed drives the common shaft.
      optical = sin(time * 0.87),
      governor = 0.26 * optical,
      t = time * 0.98 + (0.26 * (1 - cos(time * 0.87))) / 0.87;
    const blend = 1 - Math.exp(-dt * 3.5);
    focus.forEach(
      (v, i) =>
        (focus[i] = T.MathUtils.lerp(v, Number(i === state.index), blend)),
    );
    canvas.style.opacity = String(0.13 + 0.87 * smooth(time, 0, 2.4));
    for (const turn of turns) turn(t, u, optical);
    drum.rotation.y = t;
    drum.scale.x = drum.scale.z = 1 + 0.22 * focus[1];
    eye.position.z = 0.17 + 0.12 * u + 0.18 * focus[2];
    lens.scale.z = 0.123 + 0.014 * sin(t);
    wheel.rotation.z = -t * 0.43 - 0.08 * sin(3 * t);
    lever.position.z = 0.39 + 0.14 * focus[3];
    lever.rotation.z = (0.42 + governor) * sin(3 * t);
    bearing.scale.z = 0.56 + 0.28 * focus[3];
    wheel.position.z = 0.31 + 0.14 * focus[3];
    root.rotation.z = 0.045 * sin(time * 0.33);
    root.updateMatrixWorld(true);
    for (const { mesh, parts, left } of batches) {
      parts.forEach(({ node }, i) =>
        mesh.setMatrixAt(
          i,
          left
            ? reflected.multiplyMatrices(node.matrixWorld, mirror)
            : node.matrixWorld,
        ),
      );
      mesh.instanceMatrix.needsUpdate = true;
    }
    const view = views[state.index],
      wide = smooth(time, 0.35, 12.4);
    const distance = view
      ? view[2] * Math.max(1, 0.86 / camera.aspect)
      : T.MathUtils.lerp(3.85, Math.max(11.72, 14.85 / camera.aspect), wide);
    const az = view
      ? (-0.32 + 0.09 * sin(time * 0.49)) * smooth(camera.aspect, 0.16, 0.95)
      : 0.4 * cos(0.195 * time) + 0.32 * (1 - wide);
    point.set(
      view?.[0] ?? 0.29 * (1 - wide),
      view?.[1] ?? 0.92 * (1 - wide) - 0.24 * wide,
      view ? 0.38 : 0,
    );
    destination
      .set(
        sin(az) * distance,
        0.115 * sin(time * 0.33) * distance,
        cos(az) * distance,
      )
      .add(point);
    look.lerp(point, camera.position.lengthSq() ? blend : 1);
    camera.position.lerp(destination, camera.position.lengthSq() ? blend : 1);
    camera.lookAt(look);
    key.intensity = 2.4 + 0.8 * sin(time * 0.41);
    key.position.x = -4 + 3 * sin(time * 0.44);
    renderer.render(scene, camera);
    if (!state.paused && interval > 0) {
      elapsed += interval;
      count++;
    }
    if (elapsed > 1.5) {
      const fps = count / elapsed;
      const q = T.MathUtils.clamp(
        quality + (fps < 49 ? -0.2 : fps > 57 ? 0.08 : 0),
        0.75,
        1.75,
      );
      if (q !== quality) {
        quality = q;
        size();
      }
      elapsed = count = 0;
    }
    frame = requestAnimationFrame(render);
  }
  function visible() {
    cancelAnimationFrame(frame);
    last = 0;
    if (!document.hidden) frame = requestAnimationFrame(render);
  }
  document.addEventListener("visibilitychange", visible);
  visible();
  return () => {
    cancelAnimationFrame(frame);
    observer.disconnect();
    document.removeEventListener("visibilitychange", visible);
    canvas.removeEventListener("click", hit);
    for (const { mesh, left } of batches) {
      mesh.dispose();
      if (left) mesh.geometry.dispose();
    }
    for (const geo of new Set([...bins.values()].map((b) => b.geo)))
      geo.dispose();
    for (const mat of new Set([...bins.values()].map((b) => b.mat)))
      mat.dispose();
    key.shadow.dispose();
    renderer.dispose();
  };
}
