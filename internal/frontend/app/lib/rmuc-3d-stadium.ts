import * as THREE from "three";
import { FIELD_HALF_X, FIELD_HALF_Z } from "./rmuc-3d-terrain.ts";

export const STADIUM_WIDTH = 72;
export const STADIUM_DEPTH = 54;

// Small, deterministic tiles; no extra network assets. Each material is
// shared by every instance of its architectural part.
function surfaceTexture(kind: "steel" | "concrete") {
  const size = 512;
  const pixels = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const noise = ((Math.imul(x + 1, 73856093) ^ Math.imul(y + 1, 19349663)) >>> 0) % 19;
    const joint = kind === "concrete" && (x < 3 || y < 3);
    const brush = kind === "steel" ? Math.round(5 * Math.sin(y * Math.PI / 13)+3*Math.sin(y*Math.PI/3)) : 0;
    const v = joint ? 152 : 214 + noise + brush;
    pixels.set([v, v, v, 255], (y * size + x) * 4);
  }
  const texture = new THREE.DataTexture(pixels, size, size);
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(kind === "steel" ? 4 : 8, kind === "steel" ? 4 : 8);
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.needsUpdate = true;
  return texture;
}

export function createStadium(anisotropy=1) {
  const stadium = new THREE.Group();
  stadium.name = "arena-stadium";
  const steel = new THREE.MeshStandardMaterial({ color: 0x343d3a, metalness: .65, roughness: .46, map: surfaceTexture("steel") });
  steel.map!.anisotropy=Math.min(4,anisotropy);
  const concrete = surfaceTexture("concrete");concrete.anisotropy=Math.min(4,anisotropy);
  const wall = new THREE.MeshStandardMaterial({ color: 0x222a28, roughness: .92, map: concrete });
  const concourse = new THREE.MeshStandardMaterial({ color: 0x454e49, roughness: .94, map: concrete });
  const red = new THREE.MeshStandardMaterial({ color: 0xa72b39, emissive: 0x8a1824, emissiveIntensity: .85, roughness: .45 });
  const blue = new THREE.MeshStandardMaterial({ color: 0x2454ad, emissive: 0x1b499f, emissiveIntensity: .95, roughness: .45 });
  const white = new THREE.MeshStandardMaterial({ color: 0xf2eee1, emissive: 0xffebc9, emissiveIntensity: 2.2 });
  const clear = new THREE.MeshStandardMaterial({ color: 0x9ac2dc, transparent: true, opacity: .14, roughness: .24, metalness: .05, depthWrite: false });
  const cube = new THREE.BoxGeometry(1, 1, 1);
  const parts = new Map<THREE.Material, THREE.Matrix4[]>();
  const matrix = new THREE.Matrix4(), position = new THREE.Vector3(), scale = new THREE.Vector3(), quaternion = new THREE.Quaternion();
  function box(material: THREE.Material, x: number, y: number, z: number, w: number, h: number, d: number) {
    matrix.compose(position.set(x,y,z), quaternion, scale.set(w,h,d));
    const list = parts.get(material) ?? [];
    list.push(matrix.clone());
    parts.set(material, list);
  }

  // The transparent panels, rails and corner columns match the physical
  // locomotion boundary; the lake is exclusively visual.
  for (const sign of [-1, 1]) {
    const z = sign * (FIELD_HALF_Z + .055);
    box(steel, 0, .22, z, 28.2, .42, .11);
    box(clear, 0, 1.07, z, 28.2, 1.28, .045);
    box(steel, 0, 1.73, z, 28.2, .065, .075);
    for (let x = -14; x <= 14; x += 2) box(steel, x, .96, z, .075, 1.62, .085);
    for (const side of [-1, 1]) box(side === 1 ? red : blue, side * 7, .38, z - sign * .07, 13.75, .045, .035);
    const x = sign * (FIELD_HALF_X + .055);
    box(steel, x, .22, 0, .11, .42, 15);
    box(clear, x, 1.07, 0, .045, 1.28, 15);
    box(steel, x, 1.73, 0, .075, .065, 15);
    for (let iz = -7.5; iz <= 7.5; iz += 1.875) box(steel, x, .96, iz, .085, 1.62, .075);
    box(sign === 1 ? red : blue, x - sign * .08, .38, 0, .035, .045, 14.9);
  }

  // The recessed centre supports the CAD floor. Keep the console apron
  // and service bays at their original walking height.
  box(wall,0,-.83,0,49.8,1.54,25.8);
  box(steel,0,-.20,0,50.4,.24,26.4);
  for (const side of [-1, 1]) {
    const endColor = side === 1 ? red : blue;
    // Pile caps rise through the water to the deck fascia. All reuse the
    // existing concrete/steel batches and stay outside the playing surface.
    for (let i=-6;i<=6;i++) {
      box(wall,4*i,-.89,side*12.95,.68,1.5,.48);
      box(steel,4*i,-.41,side*12.98,.95,.2,.54);
    }
    for (let i=-2;i<=2;i++) {
      box(wall,side*24.96,-.89,4*i,.48,1.5,.68);
      box(steel,side*24.98,-.41,4*i,.54,.2,.95);
    }
    box(concourse,0,.015,side*10.25,49.8,.15,5.5);
    box(concourse,side*19.45,.015,0,10.9,.15,15);
    box(steel,0,.012,side*13.05,50.4,.184,.1);
    box(steel,side*25.05,.012,0,.1,.184,26);
    box(endColor,side*25.21,-.19,0,.035,.055,25.8);
    for(const z of [-1,1]){
      box(endColor,side*12.5,-.19,z*13.21,24.9,.055,.035);
      for(let x=2;x<25;x+=3)box(white,side*x,.10,z*12.8,.62,.025,.045);
    }
    // Pit pads sit beyond the field boundary, with marked parking bays and
    // workbenches. The blue pit also houses the 2026 spare/reference vehicles.
    const pitZ = side * 2.5;
    box(steel, side * 20.25, .095, pitZ, 6.1, .01, 8.4);
    for (const z of [-3.75,-1.25,1.25,3.75]) {
      box(endColor, side * 20.25, .106, pitZ + z, 5.8, .012, .065);
    }
    for (const x of [17.25,20.25,23.25])
      box(endColor, side * x, .106, pitZ, .065, .012, 7.5);
    box(steel, side * 23.6, .53, pitZ, .7, 1.06, 7.6);
    box(white, side * 23.55, 1.08, pitZ, .8, .06, 7.7);
    for (const z of [-4,4]) {
      box(steel,side*23.8,2.0,pitZ+z,.18,4,.18);
      box(endColor,side*23.65,3.35,pitZ+z,.12,.18,1);
    }
    box(steel, side*23.8, 3.95, pitZ, .25,.24,8.2);
    box(white, side*23.65,3.78,pitZ,.28,.06,7.8);
  }
  for (const [material, matrices] of parts) {
    const mesh = new THREE.InstancedMesh(cube, material, matrices.length);
    matrices.forEach((transform, index) => mesh.setMatrixAt(index, transform));
    mesh.computeBoundingBox();
    mesh.computeBoundingSphere();
    stadium.add(mesh);
  }
  const redLight = new THREE.PointLight(0xff344b, 18, 13, 2);
  redLight.position.set(13, 7, 0);
  const blueLight = new THREE.PointLight(0x477dff, 18, 13, 2);
  blueLight.position.set(-13, 7, 0);
  stadium.add(redLight, blueLight);
  return stadium;
}