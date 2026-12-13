import { fan, finish as surface } from "./light-bindery";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { captions } from "./light-captions";
import * as T from "three";
import { lightbox } from "./home-imprint/studio";
import { teamHistoryYears as years } from "../data/team-history";

const { sin, cos, PI } = Math;
const smooth = (x: number) => T.MathUtils.smoothstep(x, 0, 1);
const count = years.length + 2;

// A single printing plate per leaf. The illustration on the cover is a
// fan of bifurcating ginkgo veins, repeated as a blind print on text leaves.
function printLeaf(i: number, small: boolean) {
  const page = document.createElement("canvas");
  page.width = small ? 768 : 1280;
  page.height = ((page.width * 2) / 3) | 0;
  const c = page.getContext("2d")!;
  c.scale(page.width / 1200, page.height / 800);
  const entry = years[i - 1],
    cover = !entry;
  const tex = new T.CanvasTexture(page);
  tex.colorSpace = T.SRGBColorSpace;
  tex.anisotropy = 4;
  const gold = "#e7be78",
    ink = "#153331";
  function print(image?: HTMLImageElement) {
    c.fillStyle = cover ? ink : "#efe2c5";
    c.fillRect(0, 0, 1200, 800);
    c.strokeStyle = cover ? gold : "#876439";
    c.lineWidth = 2;
    for (const d of [24, 32]) c.strokeRect(d, d, 1200 - 2 * d, 800 - 2 * d);
    c.fillStyle = cover ? gold : ink;
    c.save();
    c.setLineDash([6, 5]);
    c.strokeStyle = cover ? "#c7a469" : "#9c815c";
    c.lineWidth = 1.2;
    c.strokeRect(12, 12, 1176, 776);
    c.restore();
    c.font = "22px monospace";
    c.fillText("JILIN UNIVERSITY    /    TARS-GO", 66, 80);
    c.fillText(entry ? String(entry.year) : "溯  光", 1040, 80);
    if (image) {
      const k = Math.min(1060 / image.width, 590 / image.height);
      const x = 600 - (image.width * k) / 2,
        y = 399 - (image.height * k) / 2;
      c.save();
      c.shadowColor = "#34251188";
      c.shadowBlur = 10;
      c.shadowOffsetY = 5;
      c.fillStyle = "#fff6df";
      c.fillRect(x - 9, y - 9, image.width * k + 18, image.height * k + 18);
      c.restore();
      c.filter = "sepia(8%) saturate(92%)";
      c.drawImage(
        image,
        600 - (image.width * k) / 2,
        399 - (image.height * k) / 2,
        image.width * k,
        image.height * k,
      );
      c.filter = "none";
      for (const sx of [-1, 1])
        for (const sy of [-1, 1]) {
          c.save();
          c.translate(
            600 + sx * ((image.width * k) / 2 + 10),
            399 + sy * ((image.height * k) / 2 + 10),
          );
          c.scale(-sx, -sy);
          c.fillStyle = "#17312d";
          c.beginPath();
          c.moveTo(0, 0);
          c.lineTo(40, 0);
          c.lineTo(0, 40);
          c.closePath();
          c.fill();
          c.strokeStyle = gold;
          c.lineWidth = 1.7;
          c.beginPath();
          c.moveTo(0, 34);
          c.lineTo(34, 0);
          c.stroke();
          c.restore();
        }
    } else {
      c.save();
      c.translate(cover ? 655 : 885, 648);
      c.rotate(-0.18);
      c.globalAlpha = cover ? 0 : 0.22;
      for (let j = -175; j <= 175; j++) {
        const a = j / 141,
          r =
            492 -
            96 * Math.exp(-Math.abs(a) * 10) +
            13 * sin(a * 21) +
            6 * sin(a * 73);
        c.lineWidth = j % 7 === 0 ? 2.2 : 0.9;
        c.beginPath();
        c.moveTo(-36, 39);
        c.bezierCurveTo(
          30,
          -85,
          r * sin(a) * 0.6,
          -r * cos(a) * 0.7,
          r * sin(a),
          -r * cos(a),
        );
        c.stroke();
      }
      c.restore();
      c.font = '104px "Songti SC",serif';
      c.fillText(entry ? String(entry.year) : i ? "续" : "溯", 84, 300);
      if (!i) c.fillText("光", 84, 420);
      if (entry) {
        c.font = '42px "Songti SC",serif';
        c.fillText(captions[entry.year], 84, 492, 740);
        c.font = "25px monospace";
        c.fillText(
          ["", "TARS  /  GO", "", "", "PCB   PWM   PID", "", "2D   /   3D"][
            i
          ] ?? "",
          84,
          555,
        );
      }
    }
    c.font = '31px "Songti SC",serif';
    c.fillText(
      entry
        ? entry.image
          ? captions[entry.year]
          : "吉林大学　·　" + entry.year
        : i
          ? "未 完 待 续"
          : "吉 林 大 学    ·    吉 甲 大 师",
      66,
      742,
      940,
    );
    c.font = "21px monospace";
    c.fillText("N°  " + String(i).padStart(2, "0"), 1030, 742);
    tex.needsUpdate = true;
  }
  print();
  let img: HTMLImageElement | undefined;
  return {
    tex,
    load(refresh: () => void) {
      if (!entry?.image || img) return;
      img = new Image();
      img.onload = () => {
        print(img);
        refresh();
      };
      img.src = entry.image.src;
    },
    close() {
      if (img) img.onload = null;
      tex.dispose();
      page.width = 0;
    },
  };
}

export function createVault(canvas: HTMLCanvasElement, refresh: () => void) {
  const renderer = new T.WebGLRenderer({
    canvas,
    antialias: true,
    powerPreference: "low-power",
  });
  const lite = innerWidth < 760 || navigator.hardwareConcurrency <= 4;
  const scene = new T.Scene(),
    camera = new T.PerspectiveCamera(33, 1, 0.1, 90);
  const env = lightbox(renderer);
  scene.environment = env.texture;
  scene.background = new T.Color(0x162522);
  scene.fog = new T.FogExp2(0x435954, 0.02);
  renderer.toneMapping = T.ACESFilmicToneMapping;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = T.PCFShadowMap;
  const key = new T.DirectionalLight(0xffe1a9, 3.1);
  key.position.set(4, 7, 4);
  key.castShadow = true;
  key.shadow.mapSize.setScalar(lite ? 512 : 1024);
  Object.assign(key.shadow.camera, {
    left: -5,
    right: 5,
    top: 5,
    bottom: -5,
    near: 0.2,
    far: 22,
  });
  key.shadow.camera.updateProjectionMatrix();
  key.shadow.normalBias = 0.008;
  key.shadow.bias = -0.00025;
  scene.add(key, new T.HemisphereLight(0xffedd1, 0x475856, 0.68));
  const rim = new T.DirectionalLight(0xffdaa1, 3);
  rim.position.set(-3, 4, -5);
  scene.add(rim);
  const fibre = surface("vellum"),
    hide = surface("hide"),
    satin = surface("satin");
  const material = (
    color: number,
    metalness: number,
    roughness: number,
    grain = fibre,
    bump = 0.004,
  ) =>
    new T.MeshStandardMaterial({
      color,
      metalness,
      roughness,
      bumpMap: grain,
      roughnessMap: grain,
      bumpScale: bump,
    });
  const brass = material(0xe0ab5e, 0.88, 0.36, satin, 0.002),
    leather = material(0x122825, 0.05, 0.68, hide, 0.011),
    paper = material(0xb19160, 0.17, 0.59);
  hide.repeat.set(3, 2);
  const relief = fan(),
    gold = material(0xffc765, 0.86, 0.37, satin, 0.0018);
  gold.side = T.DoubleSide;
  const board = new RoundedBoxGeometry(4.54, 3.06, 0.063, 2, 0.028);
  const corner = new RoundedBoxGeometry(0.24, 0.18, 0.036, 2, 0.014);
  const tool = new T.LatheGeometry(
    [
      [0, -0.21],
      [0.133, -0.21],
      [0.153, -0.2],
      [0.153, -0.18],
      [0.145, -0.17],
      [0.145, -0.15],
      [0.18, -0.14],
      [0.18, -0.12],
      [0.163, -0.11],
      [0.163, 0.11],
      [0.18, 0.12],
      [0.18, 0.14],
      [0.145, 0.15],
      [0.145, 0.17],
      [0.153, 0.18],
      [0.153, 0.2],
      [0.133, 0.21],
      [0, 0.21],
    ].map(([x, y]) => new T.Vector2(x, y)),
    40,
  );
  const cube = new T.BoxGeometry();
  function mesh(
    parent: T.Object3D,
    g: T.BufferGeometry,
    m: T.Material,
    x: number,
    y: number,
    z: number,
  ) {
    const o = new T.Mesh(g, m);
    o.position.set(x, y, z);
    o.castShadow = o.receiveShadow = true;
    parent.add(o);
    return o;
  }
  function box(
    parent: T.Object3D,
    m: T.Material,
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
  ) {
    const o = mesh(parent, cube, m, x, y, z);
    o.scale.set(w, h, d);
    return o;
  }
  // The long brass tracks on the desk meet the spine of the binding.
  const slate = material(0x0b1614, 0.04, 0.96);
  slate.roughnessMap = null;
  slate.bumpMap = null;
  slate.onBeforeCompile = (shader) => {
    shader.vertexShader =
      "varying vec3 table;\n" +
      shader.vertexShader.replace(
        "#include <begin_vertex>",
        "#include <begin_vertex>\n table=(modelMatrix*vec4(position,1.)).xyz;",
      );
    shader.fragmentShader =
      "varying vec3 table;\n" +
      shader.fragmentShader.replace(
        "#include <opaque_fragment>",
        `
    float u = table.x + table.z*.63;
    float band=exp(-pow(abs(u+4.)*.61,2.))+.37*exp(-pow(abs(u-3.7)*1.4,2.));
    outgoingLight*=vec3(.10,.16,.15)+vec3(.23,.19,.12)*band;
    #include <opaque_fragment>`,
      );
  };
  const shade = document.createElement("canvas");
  shade.width = shade.height = 256;
  const pen = shade.getContext("2d")!,
    fall = pen.createRadialGradient(128, 128, 20, 128, 128, 128);
  fall.addColorStop(0, "#000000fa");
  fall.addColorStop(0.65, "#000000bc");
  fall.addColorStop(1, "#00000000");
  pen.fillStyle = fall;
  pen.fillRect(0, 0, 256, 256);
  const shadow = new T.CanvasTexture(shade);
  const mat = new T.MeshBasicMaterial({
    map: shadow,
    transparent: true,
    depthWrite: false,
  });

  box(scene, slate, 0, -0.56, 0, 160, 0.24, 160);
  for (const x of [-2.52, 2.52]) {
    box(scene, brass, x, -0.436, 0, 0.024, 0.008, 6.85);
    box(scene, leather, x, -0.27, 0, 0.29, 0.32, 6.85);
    box(scene, brass, x, -0.105, 0, 0.055, 0.014, 6.8);
  }
  const spine = new T.Group();
  scene.add(spine);
  const rod = new T.CylinderGeometry(1, 1, 1, 40);
  for (const x of [-2.43, 2.43]) {
    const pin = mesh(spine, tool, brass, x, 0, 0);
    pin.rotation.z = PI / 2;

    const end = mesh(spine, rod, leather, x * 1.085, 0, 0);
    end.rotation.z = PI / 2;
    end.scale.set(0.105, 0.03, 0.105);
  }
  for (const x of [-1.98, -1.78, -0.18, 0, 0.18, 1.78, 1.98]) {
    const knuckle = mesh(spine, rod, brass, x, 0, 0);
    knuckle.rotation.z = PI / 2;
    knuckle.scale.set(0.147, 0.126, 0.147);
  }
  const cloth = mesh(spine, rod, leather, 0, 0, 0);
  cloth.rotation.z = PI / 2;
  cloth.scale.set(0.125, 4.62, 0.125);
  const daylight = { value: 0 };
  const face = new T.PlaneGeometry(4.5, 3);
  const pool = mesh(scene, face, mat, 0, -0.435, 0.45);
  pool.rotation.x = -PI / 2;
  pool.scale.set(1.99, 3, 1);
  pool.castShadow = false;
  // The verso accumulates the dated veins of the previous leaves.
  // Share one atlas across the closed stack; only its upper face is exposed.
  const verso = document.createElement("canvas");
  verso.width = 900;
  verso.height = 600;
  const v = verso.getContext("2d")!;
  const archive = new T.CanvasTexture(verso);
  archive.colorSpace = T.SRGBColorSpace;
  const reverse = material(0xffffff, 0.13, 0.63);
  reverse.map = archive;
  let printed = -1;
  function record(n: number) {
    if (printed === n) return;
    printed = n;
    v.fillStyle = "#18312e";
    v.fillRect(0, 0, 900, 600);
    v.strokeStyle = "#cda465";
    v.strokeRect(16, 16, 868, 568);
    v.font = "22px Georgia";
    v.textAlign = "center";
    for (let j = 0; j < 9; j++) {
      v.globalAlpha = j < n ? 1 : 0.19;
      v.fillStyle = "#ffda90";
      v.fillText(String(years[j].year), 98 + j * 88, 86);
      for (let k = -11; k <= 11; k++) {
        const x = 98 + j * 88 + k * 3.4;
        v.beginPath();
        v.moveTo(450, 564);
        v.bezierCurveTo(
          450,
          350,
          x,
          338 + 65 * cos(j * 0.8),
          x,
          109 + Math.abs(k) * 1.8,
        );
        v.stroke();
      }
    }
    v.globalAlpha = 1;
    archive.needsUpdate = true;
  }
  const leaves = Array.from({ length: count }, (_, i) => {
    const root = new T.Group();
    spine.add(root);
    const plate = printLeaf(i, lite);
    const stock = material(
      0xffffff,
      i === 0 || i === count - 1 ? 0.32 : 0.03,
      0.56,
    );
    stock.map = plate.tex;
    const cover = i === 0 || i === count - 1;
    stock.bumpMap = stock.roughnessMap = cover ? hide : fibre;
    stock.bumpScale = cover ? 0.013 : 0.003;
    stock.roughness = cover ? 0.74 : 0.78;
    const leaf = cover ? mesh(root, relief, gold, 0.32, 0.69, 0.044) : null;
    if (leaf) leaf.scale.x = 0.91;
    if (cover) {
      for (const x of [-2.155, 2.155])
        for (const y of [0.145, 2.995]) {
          mesh(root, corner, brass, x, y, 0.041);
          const rivet = mesh(root, rod, leather, x, y, 0.061);
          rivet.rotation.x = PI / 2;
          rivet.scale.set(0.026, 0.009, 0.026);
        }
    }
    // Indirect light through the tall clerestory and contact shade at the binding.
    stock.onBeforeCompile = (shader) => {
      shader.uniforms.daylight = daylight;
      shader.fragmentShader =
        "uniform float daylight;\n" +
        shader.fragmentShader.replace(
          "#include <map_fragment>",
          `
 #include <map_fragment>
 float grain=texture2D(bumpMap,vMapUv).r;
 diffuseColor.rgb*=.84+.27*grain;
 float x=vMapUv.x-.32*vMapUv.y+.11*sin(daylight*.39);
 float windowLight=smoothstep(.12,.29,x)-smoothstep(.41,.66,x);
 float binding=smoothstep(.0,.21,vMapUv.y);
 diffuseColor.rgb*=mix(vec3(.54,.66,.68),vec3(1.15,1.04,.88),windowLight)*(.45+.55*binding);
 `,
        );
    };

    const sheet = mesh(root, face, stock, 0, 1.57, 0.033);
    sheet.receiveShadow = cover;
    const rear = mesh(root, face, reverse, 0, 1.57, -0.033);
    rear.rotation.x = PI;
    rear.castShadow = false;
    sheet.castShadow = false;
    mesh(root, board, cover ? leather : paper, 0, 1.57, 0);
    for (const side of [-1, 1])
      box(root, brass, side * 2.266, 1.57, 0, 0.014, 3.05, 0.059);
    box(root, brass, 0, 3.09, 0, 4.55, 0.019, 0.059);
    const tab = box(root, brass, -1.92 + i * 0.38, 3.135, 0, 0.32, 0.08, 0.04);
    tab.rotation.z = 0.02;
    return { root, plate, leaf };
  });
  const target = new T.Vector3(0, 1.52, 0);
  canvas.addEventListener("webglcontextrestored", refresh);
  return {
    paint(p: number, t: number, w: number, h: number, detail: number) {
      const scale = Math.min(
        devicePixelRatio,
        1.5,
        Math.sqrt((lite ? 550000 : 1550000) / (w * h)),
      );
      if (
        canvas.width !== Math.floor(w * scale) ||
        canvas.height !== Math.floor(h * scale)
      )
        renderer.setSize(w * scale, h * scale, false);
      const aspect = w / h,
        portrait = aspect < 0.94;
      record(Math.floor(p + 0.05));
      daylight.value = t + p * 0.81;
      const breeze = sin(t * 0.72);
      key.position.set(5 + 1.8 * sin(t * 0.46), 5, 2.3 + 2 * smooth(p));
      key.intensity = 2.9 + 0.48 * sin(t * 0.72);
      scene.environmentRotation.y = 0.34 * sin(t * 0.32) + p * 0.14;
      spine.position.y = 0.2 + 0.016 * breeze;
      leaves.forEach(({ root, plate, leaf }, i) => {
        const d = i - p;
        if (leaf)
          leaf.scale.z =
            0.012 +
            (1 - smooth(Math.abs(d) * 1.55)) * (0.91 + 0.085 * sin(t * 0.72));
        if (Math.abs(d) < 1.6) plate.load(refresh);
        const back = smooth(-d / 0.94),
          front = smooth(d / 0.94);
        root.rotation.x =
          -0.18 -
          back * (0.44 + 0.081 * Math.min(-d, 10)) +
          front * (1.61 + 0.019 * Math.min(d, 10)) +
          0.033 * sin(t * 0.72 - i * 0.33);
        root.position.z = d * 0.045;
        root.position.y = -Math.abs(d) * 0.022;
      });
      const finish = smooth(p - 9);
      const yaw =
        0.36 +
        detail * 0.22 -
        0.27 * sin(p * 0.32) -
        0.12 * Math.exp(-((p - 7) ** 2)) +
        0.1 * finish +
        0.032 * sin(t * 0.39);
      const pitch =
        0.37 -
        0.22 * detail +
        0.07 * cos(p * 0.62) +
        0.17 * finish +
        0.015 * breeze;
      const distance =
        (portrait ? 9.65 / aspect : Math.max(10.2, 9.4 / aspect)) *
        (1 -
          0.102 * (1 - smooth(p)) +
          0.09 * finish -
          0.07 * Math.exp(-((p - 7) ** 2)));
      target.set(0.32 * detail, 1.52 + 0.23 * detail, 0);
      camera.aspect = aspect;
      camera.position
        .set(sin(yaw) * cos(pitch), sin(pitch), cos(yaw) * cos(pitch))
        .multiplyScalar(distance * (1 - detail * (portrait ? 0.28 : 0.43)))
        .add(target);
      camera.lookAt(target);
      camera.setViewOffset(w, h, 0, portrait ? h * 0.098 : -h * 0.033, w, h);
      renderer.render(scene, camera);
    },
    dispose() {
      canvas.removeEventListener("webglcontextrestored", refresh);
      const materials = new Set<T.Material>();
      scene.traverse((o) => {
        if (o instanceof T.Mesh) materials.add(o.material);
      });
      materials.forEach((m) => m.dispose());
      [
        cube,
        face,
        rod,
        fibre,
        archive,
        env,
        key.shadow,
        hide,
        satin,
        shadow,
        board,
        corner,
        tool,
        relief,
      ].forEach((g) => g.dispose());
      leaves.forEach((l) => l.plate.close());
      renderer.dispose();
    },
  };
}
export type Vault = ReturnType<typeof createVault>;
