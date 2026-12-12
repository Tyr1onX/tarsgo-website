import { cue, end, type OpeningSound } from "./sound";
import { prepareDrive } from "./drive";
import * as T from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import { landscape, leaves, lightbox, footprintOf } from "./studio";
import { brandPlate } from "./brand";
import { lens } from "./lens";

import { INFANTRY_APPEARANCE_ASSETS } from "../../lib/rmuc-infantry-appearance-assets";
import { CAD_MODELS } from "../../lib/rmul-3d-cad-assets";

export function startImprint(
  canvas: HTMLCanvasElement,
  scroll: HTMLElement,
  signal: AbortSignal,
  handoff: () => void,
  fallback: () => void,
  sound: { current: OpeningSound | null },
) {
  if (signal.aborted) return;
  const gl = canvas.getContext("webgl2", { powerPreference: "high-performance" });
  if (!gl?.getExtension("EXT_color_buffer_float")) {
    gl?.getExtension("WEBGL_lose_context")?.loseContext();
    return fallback();
  }
  canvas.addEventListener("webglcontextlost", fallback, { signal });
  const renderer = new T.WebGLRenderer({ canvas, context: gl });
  renderer.debug.onShaderError = fallback;
  renderer.setClearAlpha(0);
  renderer.shadowMap.enabled = true;
  renderer.localClippingEnabled = true;
  const scene = new T.Scene(),
    camera = new T.PerspectiveCamera(37, 1, 0.025, 150);
  const mirrorCam = camera.clone(),
    mirror = new T.WebGLRenderTarget(1, 1, { type: T.HalfFloatType });
  const V = (x = 0, y = 0, z = 0) => new T.Vector3(x, y, z);
  const { sin, cos, min, max, PI } = Math;
  const mix = T.MathUtils.lerp,
    step = (a: number, b: number, x: number) => T.MathUtils.smoothstep(x, a, b);
  // Original imprint mask and final plate, matched to the parked film frame.
  const seal = new T.TextureLoader().load("/assets/images/Home/imprint-seal-bdc275a5.png", undefined, undefined, () => {
    if (!signal.aborted) fallback();
  });
  const post = lens(renderer, seal);
  const { floor, uniforms } = landscape(scene, mirror);
  const plate = brandPlate(scene, signal);
  const x0 = 9.55,
    z0 = 1.7;
  // Render the real hero's normals from the viewing camera. The thin leaves
  // catch the relief in exactly the perspective of the car behind them.
  const proof = new T.Scene(),
    relief = new T.WebGLRenderTarget(1, 1);
  proof.overrideMaterial = new T.MeshNormalMaterial({ side: T.DoubleSide });
  proof.rotation.y = -0.15;
  const imprint = { press: { value: 0 }, dieMap: { value: relief.texture }, dieView: { value: new T.Matrix4() } };
  const twist = leaves(scene, x0, -z0, imprint);
  const environment = lightbox(renderer);
  scene.environment = environment.texture;
  const edgeLight = new T.DirectionalLight(0xffdfa0, 0);
  edgeLight.position.set(0, 1, -1);
  scene.add(edgeLight);
  const key = new T.DirectionalLight(0xffdeb0, 2.6);
  key.position.set(-2.7, 4, -3);
  key.castShadow = true;
  key.shadow.mapSize.set(1024, 1024);
  key.shadow.bias = -0.00018;
  key.shadow.normalBias = 0.0013;
  key.shadow.radius = 2;
  const fill = new T.DirectionalLight(0xd4efe8, 1.5);
  fill.position.set(3, 2, 3);
  scene.add(key, key.target, fill, new T.HemisphereLight(0xedf1ed, 0x39443c, 0.47));

  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  async function model(url: string) {
    const response = await fetch(url, { signal });
    if (!response.ok) throw Error(url + " " + response.status);
    const payload = await response.arrayBuffer();
    const magic = new Uint8Array(payload, 0, 2);
    const bytes =
      magic[0] === 31 && magic[1] === 139
        ? await new Response(
            new Blob([payload]).stream().pipeThrough(new DecompressionStream("gzip")),
          ).arrayBuffer()
        : payload;
    signal.throwIfAborted();
    return (await loader.parseAsync(bytes, "")).scene;
  }
  const main = new T.Group(),
    mate = new T.Group(),
    arena = new T.Group();
  scene.add(main, mate, arena);
  const lamps: T.MeshStandardMaterial[] = [];
  const ground = new T.Plane(V(0, 1, 0), 0.001);
  const contact = document.createElement("canvas");
  contact.width = contact.height = 128;
  const ctx = contact.getContext("2d")!;
  const shade = ctx.createRadialGradient(64, 64, 1, 64, 64, 64);
  shade.addColorStop(0, "rgba(0,0,0,.98)");
  shade.addColorStop(0.5, "rgba(0,0,0,.83)");
  shade.addColorStop(1, "rgba(0,0,0,0)");
  ctx.fillStyle = shade;
  ctx.fillRect(0, 0, 128, 128);
  const shadowMat = new T.MeshBasicMaterial({
    map: new T.CanvasTexture(contact),
    transparent: true,
    depthWrite: false,
  });
  const footprint = new T.PlaneGeometry(1.3, 1.3);
  function cast(group: T.Group, child: T.Group) {
    group.add(child);
    const foot = new T.Mesh(footprint, shadowMat);
    foot.rotation.x = -PI / 2;
    foot.position.y = 0.006;
    group.add(foot);
    const materials = new Map<string, T.MeshStandardMaterial>();
    child.traverse((o) => {
      if (!(o instanceof T.Mesh)) return;
      o.castShadow = o.receiveShadow = true;
      const name = o.material.name.replace(/_\d+$/, "");
      const material = /team|emitter/.test(o.name) ? "amber" : name;
      if (!materials.has(material)) {
        const [color, metalness, roughness] = (
          {
            light: [0xd8ceae, 0.84, 0.3],
            frame: [0x48534f, 0.76, 0.32],
            panel: [0x273633, 0.78, 0.28],
            wheel: [0x171b1b, 0.1, 0.72],
            lens: [0x526966, 0.9, 0.14],
            amber: [0xd0ad69, 0.42, 0.24],
          } as Record<string, number[]>
        )[material] || [0x292c2b, 0.6, 0.4];
        const mat = new T.MeshStandardMaterial({
          color,
          metalness,
          roughness,
          side: T.DoubleSide,
          clippingPlanes: [ground],
        });
        if (material === "amber") {
          mat.emissive.setHex(0xffb747);
          lamps.push(mat);
        }
        materials.set(material, mat);
      }
      o.material = materials.get(material)!;
    });
  }
  const sections: { part: T.Object3D; rest: number; delay: number; height: number }[] = [];
  const fieldTime = { value: 0 };
  function finishField(shader: Parameters<T.Material["onBeforeCompile"]>[0]) {
    shader.uniforms.fieldTime = fieldTime;
    shader.vertexShader =
      "varying vec3 fieldPos;\n" +
      shader.vertexShader.replace(
        "#include <worldpos_vertex>",
        "#include <worldpos_vertex>\nfieldPos=(modelMatrix*vec4(transformed,1.)).xyz;",
      );
    shader.fragmentShader =
      "varying vec3 fieldPos; uniform float fieldTime;\n" +
      shader.fragmentShader.replace(
        "#include <emissivemap_fragment>",
        `
    vec2 p=fieldPos.xz-vec2(${x0},-${z0});
    float reach=length(p);
    float open=smoothstep(16.,19.8,fieldTime);
    float pulse=exp(-abs(reach-(20.-fieldTime)*5.)*.96);
    totalEmissiveRadiance*=.48+1.35*open+3.3*pulse;
    vec2 pitch=fieldPos.xz*2.;
    vec2 gap=abs(fract(pitch)-.5);
    vec2 joint=1.-smoothstep(vec2(.001),fwidth(pitch)+.001,gap);
    diffuseColor.rgb*=1.-.25*max(joint.x,joint.y)*(1.-smoothstep(5.,15.,length(cameraPosition-fieldPos)));
    float pool=exp(-.24*reach);
    totalEmissiveRadiance+=vec3(.057,.037,.012)*pool*open;
  `,
      );
  }
  function field(root: T.Group) {
    root.rotation.x = -PI / 2;
    const box = new T.Box3().setFromObject(root),
      c = box.getCenter(V());
    root.position.set(x0 - c.x, -box.min.y - 0.255, -z0 - c.z);
    arena.add(root);
    const palette = new Map<string, T.MeshStandardMaterial>();
    root.traverse((o) => {
      if (!(o instanceof T.Mesh)) return;
      const { r, g, b } = o.material.color;
      const tone =
        r > g * 1.6 && r > b * 1.6
          ? "gold"
          : b > r * 1.45 || g > r * 1.5
            ? "jade"
            : r > 0.88
              ? "line"
              : r > 0.36
                ? "stone"
                : r < 0.05
                  ? "black"
                  : "graphite";
      if (!palette.has(tone)) {
        const [color, metalness, roughness, emissive] = {
          gold: [0xe3a853, 0.72, 0.3, 0xb07127],
          jade: [0xa3d7bf, 0.52, 0.37, 0x548272],
          line: [0xc3b38e, 0.63, 0.39, 0x373222],
          stone: [0x565e54, 0.75, 0.42, 0],
          graphite: [0x15201d, 0.38, 0.68, 0],
          black: [0x111716, 0.4, 0.5, 0],
        }[tone];
        palette.set(
          tone,
          new T.MeshStandardMaterial({ color, metalness, roughness, emissive, side: T.DoubleSide }),
        );
      }
      o.material = palette.get(tone)!;
      o.material.onBeforeCompile = finishField;
      o.receiveShadow = true;
      o.castShadow = !o.parent?.name.startsWith("floor");
    });
    root.updateMatrixWorld(true);
    for (const part of root.children[0].children) {
      const b = new T.Box3().setFromObject(part);
      sections.push({
        part,
        rest: part.position.z,
        delay: part.name.startsWith("floor") ? 0 : Math.min(2.4, Math.abs(b.getCenter(V()).x) * 0.095),
        height: b.max.y + 0.12,
      });
    }
  }
  let leadDrive: (t: number) => void, partnerDrive: (t: number) => void;
  let ready = false,
    profile: Float32Array | undefined;
  async function load() {
    const [hero, partner, track] = await Promise.all([
      ...["04", "03"].map((n) => model(INFANTRY_APPEARANCE_ASSETS.find((a) => a.number === n)!.url)),
      model(CAD_MODELS.rmucField.url),
    ]);
    signal.throwIfAborted();
    profile = footprintOf(hero);
    cast(main, hero);
    cast(mate, partner);
    field(track);
    leadDrive = prepareDrive(main, hero, "04");
    partnerDrive = prepareDrive(mate, partner, "03");
    leadDrive(0);
    partnerDrive(0);
    proof.add(hero.clone());
    await renderer.compileAsync(scene, camera);
    ready = true;
  }
  const pointer = new T.Vector2(),
    mouse = new T.Vector2();
  addEventListener(
    "pointermove",
    (e) => {
      if (e.pointerType === "mouse")
        pointer.set((2 * e.clientX) / innerWidth - 1, 1 - (2 * e.clientY) / innerHeight);
    },
    { signal },
  );
  document.addEventListener("pointerleave", () => pointer.set(0, 0), { signal });
  let scrollRange = 1;
  function resize() {
    const w = scroll.clientWidth,
      h = scroll.clientHeight,
      aspect = w / h;
    scrollRange = max(1, scroll.scrollHeight - h);
    const ratio = min(devicePixelRatio, 1.5, Math.sqrt(1780000 / (w * h)));
    const width = Math.round(w * ratio),
      height = Math.round(h * ratio);
    renderer.setSize(width, height, false);
    camera.aspect = aspect;
    mirror.setSize(Math.round(width * 0.65), Math.round(height * 0.65));
    relief.setSize(Math.round(width * 0.64), Math.round(height * 0.64));
    const displayWidth = min(2.32 * w, max(w, (h * 16) / 9)),
      displayHeight = (displayWidth * 9) / 16;

    post.resize(width, height, aspect, new T.Vector2(w / displayWidth, h / displayHeight));
  }
  const observer = new ResizeObserver(resize);
  observer.observe(scroll);
  resize();

  // Seconds, orbit radius, elevation, yaw, subject height, roll, vertical field of view.
  const keys = [
    [0, 3.25, 0.09, -0.02, 0.89, -0.126, 36],
    [1.8, 2.63, 0.57, 0.39, 0.84, 0.06, 38],
    [3.5, 2.25, 0.27, 1.23, 0.69, 0.14, 36],
    [5.2, 2.16, 0.09, 1.94, 0.421, 0.025, 35],
    [6.5, 1.78, 0.19, 2.67, 0.35, -0.065, 34],
    [8, 2.05, 0.22, 3.95, 0.36, 0, 34],
    [9.8, 1.13, 0.16, 4.99, 0.49, 0.08, 34],
    [11.5, 1.79, -0.042, 5.88, 0.36, 0.012, 36],
    [13.6, 2.16, 0.12, 6.84, 0.325, -0.08, 42],
    [15.5, 3.2, 0.31, 7.71, 0.31, -0.095, 49],
    [17.25, 5.8, 0.65, 8.62, 0.5, 0.035, 46],
    [19.55, 25.6, 0.99, 9.85, 0.53, 0.07, 44],
    [21.7, 32.7, 1.52, 9.43, 0, 0, 42],
    [24, 24, 1.57, 9.425, 0, 0, 39],
    [26, 22, 1.57, 9.425, 0, 0, 39],
  ];
  function path(t: number) {
    const i = keys.findIndex((k) => k[0] > t);
    const a = keys[i - 1],
      b = keys[i],
      before = keys[max(0, i - 2)],
      after = keys[min(keys.length - 1, i + 1)];
    const span = b[0] - a[0],
      u = (t - a[0]) / span;
    return a.map((v, j) => {
      const m = ((b[j] - before[j]) * span) / (b[0] - before[0]);
      const n = ((after[j] - a[j]) * span) / (after[0] - a[0]);
      return mix(v, b[j], u * u * (3 - 2 * u)) + u * (1 - u) * (m * (1 - u) - n * u);
    });
  }
  const target = V(),
    refTarget = V();
  function shoot(t: number) {
    const [, radius, pitch, yaw, height, roll, fov] = path(t);
    const wide = step(16.3, 20.4, t);
    const parallax = 1 - step(10, 16, t);
    const portrait = 1 - step(0.55, 1, camera.aspect);
    const crane = portrait * 0.54 * step(12.6, 14.95, t) * (1 - step(15.55, 18.85, t));
    // Pass to the right of 04 instead of taking the lens through its chassis.
    const pass = step(12.5, 13.65, t) * (1 - step(13.65, 14.95, t));
    const a = yaw + mouse.x * 0.135 * parallax + (0.69 - 0.64 * portrait) * pass,
      b = pitch + mouse.y * 0.066 * parallax + crane + 0.18 * pass;
    const safe = mix(1.33 - 0.29 * step(5, 8, t) + 0.12 * step(12, 14, t), mix(1.68, 0.947, portrait), wide);
    const pair = portrait * step(15.3, 16.2, t) * (1 - step(16.6, 18.6, t));
    const zoom = max(1, (safe + 0.9 * portrait * step(14.95, 15.95, t) * (1 - step(15.95, 17.2, t))) / camera.aspect);
    const opening = 1 - step(0, 1.45, t);
    const stacked = camera.aspect < 1.16;
    const follow = step(12.75, 14.55, t) * (1 - step(15.15, 17.25 - 0.65 * portrait, t));
    const r =
      mix(radius, 1.74, follow) *
      zoom *
      (1 + opening * (stacked ? 0.09 : 0.25 + 0.32 * (1 - step(1.16, 1.7, camera.aspect))));
    const axle = step(8.4, 9.95, t) * (1 - step(10.3, 11.9, t));
    target.set(main.position.x, mix(height, 0.195, axle), main.position.z);
    if (stacked) target.y -= 0.094 * r * opening;
    else target.x -= 0.114 * camera.aspect * r * opening;
    target.z -= (1.14 + 0.32 * portrait) * step(13.45, 15.9, t);
    target.lerp(V(mate.position.x, 0.225, mate.position.z), follow);
    target.x = mix(target.x, (main.position.x + mate.position.x) / 2, pair);
    target.z = mix(target.z, (main.position.z + mate.position.z) / 2, pair);
    target.lerp(V(x0, 0, -z0), wide);
    camera.position
      .set(sin(a) * cos(b), sin(b), cos(a) * cos(b))
      .multiplyScalar(r)
      .add(target);
    camera.position.y = max(0.12, camera.position.y);
    camera.lookAt(target);
    camera.rotateZ(roll + portrait * PI * 0.5 * step(16, 20.6, t));
    camera.fov = fov;
    camera.near = 0.022 + 0.25 * wide;
    camera.updateProjectionMatrix();
    const exit = step(0, 0.74, t);
    plate(camera, exit, mouse);
    if (scroll.style.getPropertyValue("--invitation") !== String(1 - exit))
      scroll.style.setProperty("--invitation", String(1 - exit));
    return r - 0.38 * step(0, 3, t) * (1 - step(4, 8, t));
  }
  function choreography(t: number, clock: number) {
    fieldTime.value = t;
    twist(t, clock, mouse, profile);
    if (ready) {
      leadDrive(t);
      partnerDrive(t);
    }
    const power = step(6.85, 8.25, t);
    for (const m of lamps) m.emissiveIntensity = 0.02 + power * (1.85 + 1.7 * Math.exp(-((t - 8.32) ** 2) * 3));
    const raise = step(10.9, 14.4, t);
    arena.visible = t > 10.9 && ready;
    if (arena.visible)
      for (const { part, rest, delay, height } of sections) {
        part.position.z = rest - height * (1 - step(10.9 + delay, 13.3 + delay, t));
      }
    floor.position.y = -0.001 - 0.42 * step(13.24, 14.5, t);
    ground.constant = -floor.position.y;
    shadowMat.opacity = step(4.05, 5.5, t);
    key.intensity = 2.5 - 1.74 * raise;
    fill.intensity = 1.4 - 0.98 * raise;
    edgeLight.intensity = step(5.3, 7.3, t) * (1 - step(16, 19, t)) * 1.64;
    edgeLight.position.set(sin(t * 0.92), 0.63, cos(t * 0.92));
    scene.environmentIntensity = 0.64 - 0.32 * raise;
    uniforms.unfold.value = step(9.6, 11, t);
    uniforms.clock.value = clock;
    const size = 1.15 + 3.85 * raise + 13 * step(16, 19, t);
    const shadow = key.shadow.camera;
    Object.assign(shadow, { left: -size, right: size, bottom: -size, top: size, near: 0.1, far: size * 5 + 12 });
    shadow.updateProjectionMatrix();
    key.target.position.copy(main.position).lerp(V(x0, 0, -z0), step(16, 19, t));
    key.position
      .set(-2.7, 4, -3)
      .multiplyScalar(1 + size * 0.32)
      .add(key.target.position);
    key.shadow.normalBias = 0.001 * size;
    scene.environmentRotation.y = 0.19 * t + mouse.x * 0.11;
  }
  function draw(t: number, clock: number) {
    choreography(t, clock);
    const focus = shoot(t);
    imprint.press.value = step(3.42, 4.61, t) * (1 - step(5.93, 6.94, t));
    if (imprint.press.value > 0 && ready) {
      camera.updateMatrixWorld();
      imprint.dieView.value.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
      renderer.setRenderTarget(relief);
      renderer.render(proof, camera);
    }
    if (t < 11) {
      mirrorCam.copy(camera);
      mirrorCam.position.y *= -1;
      mirrorCam.up.set(0, -1, 0).applyQuaternion(camera.quaternion);
      mirrorCam.up.y *= -1;
      refTarget.copy(target);
      refTarget.y *= -1;
      mirrorCam.lookAt(refTarget);
      mirrorCam.updateMatrixWorld();
      uniforms.vp.value.multiplyMatrices(mirrorCam.projectionMatrix, mirrorCam.matrixWorldInverse);
      floor.visible = false;
      renderer.setRenderTarget(mirror);
      renderer.render(scene, mirrorCam);
      floor.visible = true;
    }
    renderer.shadowMap.autoUpdate = t >= 11;
    renderer.setRenderTarget(post.frame);
    renderer.render(scene, camera);
    renderer.shadowMap.autoUpdate = true;
    post.render(t, focus, camera.near);
  }

  let t = 0,
    last = performance.now(),
    auto = false,
    clock = 0,
    request = 0;
  let loading = false,
    deadline = 0,
    frames = 0,
    sample = last;
  function frame(now: number) {
    if (signal.aborted) return;
    try {
      const dt = min(0.06, (now - last) / 1000);
      last = now;
      const fraction = min(1, max(0, scroll.scrollTop / scrollRange));
      // Avoid the field and both CAD downloads for visitors who immediately skip.
      if (!loading && fraction > 0) {
        loading = true;
        deadline = window.setTimeout(fallback, 30000);
        load()
          .then(() => clearTimeout(deadline))
          .catch(() => {
            if (!signal.aborted) fallback();
          });
      }
      const dest = min(ready ? cue : 0.74, (cue * fraction) / 0.985);
      if (fraction < 0.97) auto = false;
      if (ready && fraction >= 0.985 && t >= cue - 0.025) auto = true;
      if (auto) t = min(end, t + dt);
      else t += T.MathUtils.clamp((dest - t) * (1 - Math.exp(-dt * 7.6)), -4.5 * dt, 4 * dt);
      clock += dt;
      mouse.lerp(pointer, 1 - Math.exp(-dt * 4.8));
      draw(t, clock);
      sound.current?.frame(t, auto, main, mate, camera);
      if (t >= end && auto) return handoff();
      // Bail out on sustained severe frame starvation, excluding hidden tabs and initial compilation.
      if (document.hidden || clock < 1) {
        sample = now;
        frames = 0;
      }
      frames++;
      if (now - sample > 2000) {
        if (frames < 20) return fallback();
        sample = now;
        frames = 0;
      }
      request = requestAnimationFrame(frame);
    } catch {
      fallback();
    }
  }
  signal.addEventListener(
    "abort",
    () => {
      cancelAnimationFrame(request);
      clearTimeout(deadline);
      observer.disconnect();
      const resources = new Set<T.Material | T.BufferGeometry>([
        footprint,
        shadowMat,
        proof.overrideMaterial!,
      ]);
      scene.traverse((o) => {
        if (o instanceof T.InstancedMesh) o.dispose();
        if (o instanceof T.Mesh) {
          resources.add(o.geometry);
          resources.add(o.material);
        }
      });
      for (const resource of resources) resource.dispose();
      for (const resource of [seal, shadowMat.map!, key.shadow, environment, mirror, relief, post])
        resource.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
    },
    { once: true },
  );
  request = requestAnimationFrame(frame);
}
