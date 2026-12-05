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
  ink.font = "900 120px system-ui, sans-serif";
  ink.lineJoin = "round";
  ink.lineWidth = 6;
  ink.strokeStyle = "#10151b";
  ink.strokeText(number, 128, 66, 216);
  ink.fillStyle = "#f6f8f9";
  ink.fillText(number, 128, 66, 216);
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 4;
  // Painted identifiers retain contrast across direct light and shadow.
  return new THREE.MeshBasicMaterial({
    map, alphaTest: .35, depthWrite: false, toneMapped: false,
    polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2,
  });
}

export function applyArmorNumber(robot: THREE.Object3D, number: string, material: THREE.Material,
  sharedDecals?:WeakMap<THREE.BufferGeometry,THREE.BufferGeometry>) {
  const point = new THREE.Vector3(), side = new THREE.Vector3();
  robot.traverse(object => {
    if (!(object instanceof THREE.Mesh)) return;
    const face = faces.get(object);
    if (!face) return;
    const { normal, right, up } = face;
    const source = object.geometry;
    const cache=object.userData.cadPart?sharedDecals:undefined;
    const reused=cache?.get(source);
    if(reused){addArmorNumber(object,reused,material,number);return;}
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
    const labelHeight = Math.min(extent.y * .92, extent.x * .49);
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
    cache?.set(source,geometry);
    addArmorNumber(object,geometry,material,number);
  });
}

function addArmorNumber(object:THREE.Mesh,geometry:THREE.BufferGeometry,material:THREE.Material,number:string) {
  const decal=new THREE.Mesh(geometry,material);
  decal.name="armor-number-"+number;
  decal.renderOrder=1;
  decal.raycast=THREE.Object3D.prototype.raycast;
  object.add(decal);
}
