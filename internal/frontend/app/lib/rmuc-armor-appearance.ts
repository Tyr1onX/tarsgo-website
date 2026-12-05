import * as THREE from "three";

type Face = {normal: THREE.Vector3; right: THREE.Vector3; up: THREE.Vector3};
const faces = new WeakMap<THREE.Mesh, Face>();

// Local surface basis. Looking at any plate from outside of the chassis,
// +U reads right and +V reads up, including tilted CAD side plates.
export function registerArmorFace(
  panel: THREE.Mesh, normal: THREE.Vector3, vertical = new THREE.Vector3(0, 1, 0),
) {
  const facing = normal.clone().normalize();
  const right = vertical.clone().cross(facing).normalize();
  faces.set(panel, { normal: facing, right, up: facing.clone().cross(right) });
}

export function armorNumberMaterial(number: string) {
  if (typeof document === "undefined") return null;
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 128;
  const ink = canvas.getContext("2d");
  if (!ink) return null;
  ink.textAlign = "center";
  ink.textBaseline = "middle";
  ink.font = "900 109px system-ui, sans-serif";
  ink.fillStyle = "#e6eced";
  ink.fillText(number, 128, 68, 174);
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 4;
  return new THREE.MeshStandardMaterial({
    map, roughness: .72, alphaTest: .35, depthWrite: false,
    polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2,
    emissiveIntensity: 0,
  });
}

export function applyArmorNumber(robot: THREE.Object3D, number: string, material: THREE.Material) {
  const point = new THREE.Vector3(), side = new THREE.Vector3();
  robot.traverse(object => {
    if (!(object instanceof THREE.Mesh)) return;
    const face = faces.get(object);
    if (!face) return;
    const { normal, right, up } = face;
    const source = object.geometry;
    const positions = source.getAttribute("position");
    const projected = new THREE.Box2();
    let surface = -Infinity;
    for (let i = 0; i < positions.count; i++) {
      point.fromBufferAttribute(positions, i);
      projected.expandByPoint(new THREE.Vector2(point.dot(right), point.dot(up)));
      surface = Math.max(surface, point.dot(normal));
    }
    const extent = projected.getSize(new THREE.Vector2());
    const center = projected.getCenter(new THREE.Vector2());
    const labelHeight = Math.min(extent.y * .84, extent.x * .44);
    const labelWidth = labelHeight * 2;
    const uv = new Float32Array(positions.count * 2);
    for (let i = 0; i < positions.count; i++) {
      point.fromBufferAttribute(positions, i);
      uv[2 * i] = .5 + (point.dot(right) - center.x) / labelWidth;
      uv[2 * i + 1] = .5 + (point.dot(up) - center.y) / labelHeight;
    }
    const index = source.index;
    const triangles: number[] = [];
    const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
    const vertex = (i: number) => index ? index.getX(i) : i;
    // Reuse the outer triangles of the plate itself. Each pixel lies on its
    // original CAD or concept surface, even when the plate is oblique.
    for (let i = 0, count = index?.count ?? positions.count; i < count; i += 3) {
      const ia = vertex(i), ib = vertex(i + 1), ic = vertex(i + 2);
      a.fromBufferAttribute(positions, ia);
      b.fromBufferAttribute(positions, ib);
      c.fromBufferAttribute(positions, ic);
      if (Math.max(a.dot(normal), b.dot(normal), c.dot(normal)) < surface - .012) continue;
      side.subVectors(b, a).cross(c.sub(a)).normalize();
      if (side.dot(normal) > .70) triangles.push(ia, ib, ic);
    }
    if (!triangles.length) return;
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", positions);
    geometry.setAttribute("normal", source.getAttribute("normal"));
    geometry.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
    geometry.setIndex(triangles);
    const decal = new THREE.Mesh(geometry, material);
    decal.name = "armor-number-" + number;
    decal.renderOrder = 1;
    decal.raycast = THREE.Object3D.prototype.raycast;
    object.add(decal);
  });
}

type Team = "red" | "blue";
export function setArmorFinish(material: THREE.MeshStandardMaterial, team: Team) {
  const color = team === "red" ? 0xff4147 : 0x236aff;
  material.color.setHex(color);
  material.emissive.setHex(color);
  material.emissiveIntensity = .65;
  return material;
}

export function setRobotAppearanceLight(robot: THREE.Object3D, active: boolean) {
  const team = robot.userData.team as Team;
  robot.traverse(object => {
    if (!(object instanceof THREE.Mesh) || !(object.material instanceof THREE.MeshStandardMaterial)) return;
    if (!object.userData.armorLed && !object.userData.cadTeamLight) return;
    const material = object.material;
    if (object.userData.cadTeamLight || robot.userData.visualConcept) setArmorFinish(material, team);
    else {
      material.color.setHex(team === "blue" ? 0x236aff : 0xff232a);
      material.emissiveIntensity = .9;
    }
    if (!active) {
      material.emissiveIntensity = 0;
      material.color.setHex(0x242830);
    }
  });
}
