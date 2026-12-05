import * as THREE from "three";
import { registerArmorFace } from "./rmuc-armor-appearance.ts";

// Original game silhouettes in arena metres. Visible mounts and housings are
// illustrative. Their pivots follow the existing game joints.
const shell = new THREE.MeshStandardMaterial({ color: 0x252a31, metalness: .42, roughness: .42 });
const edge = new THREE.MeshStandardMaterial({ color: 0x424950, metalness: .61, roughness: .40 });
const frame = new THREE.MeshStandardMaterial({ color: 0x161a1e, metalness: .44, roughness: .55 });
const rubber = new THREE.MeshStandardMaterial({ color: 0x15191e, roughness: .84 });
const glass = new THREE.MeshStandardMaterial({ color: 0x344d56, metalness: .5, roughness: .19 });
const lamp = new THREE.MeshStandardMaterial({ roughness: .27, toneMapped: false });

function cadMesh(asset:THREE.Group|undefined, name:string) {
  const object=asset?.getObjectByName(name);
  return object instanceof THREE.Mesh && object.material instanceof THREE.MeshStandardMaterial
    ? object as THREE.Mesh<THREE.BufferGeometry,THREE.MeshStandardMaterial> : undefined;
}

function addCad(parent:THREE.Group, source:THREE.Mesh, name:string, material=source.material) {
  const mesh=source.clone(false);
  mesh.name=name;
  mesh.material=material;
  mesh.userData.cadPart=true;
  mesh.raycast=THREE.Object3D.prototype.raycast;
  parent.add(mesh);
  return mesh;
}

type ConceptCad = {
  armor:ReturnType<typeof cadMesh>;
  armorLens:ReturnType<typeof cadMesh>;
  brackets:ReturnType<typeof cadMesh>;
  housing:ReturnType<typeof cadMesh>;
  diffuser:ReturnType<typeof cadMesh>;
  hub:ReturnType<typeof cadMesh>;
  steeringPlate:ReturnType<typeof cadMesh>;
  lensMaterial:THREE.MeshStandardMaterial|undefined;
  color:number;
};

function place(parent: THREE.Object3D, mesh: THREE.Object3D, x: number, y: number, z: number) {
  mesh.position.set(x, y, z);
  parent.add(mesh);
}

function block(parent: THREE.Group, size: [number, number, number], x: number, y: number, z: number, material = shell) {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(...size), material);
  place(parent, mesh, x, y, z);
  return mesh;
}

function outline(points: readonly (readonly [number, number])[], depth: number, bevel: number) {
  const profile = new THREE.Shape();
  profile.moveTo(...points[0]);
  for (const point of points.slice(1)) profile.lineTo(...point);
  profile.closePath();
  const mesh = new THREE.ExtrudeGeometry(profile, {
    depth: depth - bevel * 2, bevelEnabled: bevel > 0, bevelSegments: 1,
    bevelSize: bevel, bevelThickness: bevel, curveSegments: 1,
  });
  mesh.translate(0, 0, bevel - depth / 2);
  return mesh;
}

function faceted(parent: THREE.Group, w: number, h: number, d: number, x: number, y: number, z: number, material = shell, inset = .025) {
  const bevel = Math.min(.006, h * .15, d * .18);
  const l = w / 2 - bevel, b = h / 2 - bevel, c = Math.min(inset, l * .35, b * .75);
  const mesh = new THREE.Mesh(outline([
    [-l + c, -b], [l - c, -b], [l, -b + c], [l, b - c],
    [l - c, b], [-l + c, b], [-l, b - c], [-l, -b + c],
  ], d, bevel), material);
  place(parent, mesh, x, y, z);
  return mesh;
}

function ring(parent: THREE.Group, radius: number, height: number, x: number, y: number, z: number, material = edge) {
  const mesh = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, height, 16), material);
  place(parent, mesh, x, y, z);
  return mesh;
}

function brace(parent: THREE.Group, from: [number,number,number], to: [number,number,number], thickness: number, material = edge) {
  const a = new THREE.Vector3(...from), b = new THREE.Vector3(...to), direction = b.clone().sub(a);
  const link = a.add(b).multiplyScalar(.5);
  const mesh = block(parent, [thickness, direction.length(), thickness], ...link.toArray(), material);
  mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), direction.normalize());
}

function armor(chassis: THREE.Group, face: number, width: number, y: number, distance: number, cad:ConceptCad) {
  const socket = new THREE.Group();
  socket.name = "armor-mount-" + face;
  socket.rotation.y = face * Math.PI / 2;
  socket.position.set(Math.sin(socket.rotation.y) * distance, y, Math.cos(socket.rotation.y) * distance);
  const plate = faceted(socket, width, .112, .019, 0, 0, 0, frame, .011);
  plate.name = "armor-panel-" + face;
  plate.userData = {hitPlate: true, armorSurface: true};
  // Keep the training detector at its original plane and dimensions.
  const led = block(socket, [width * .75, .008, .006], 0, .037, .017, lamp);
  led.name = "armor-light-" + face;
  led.userData.hitPlate=true;
  if(cad.armor&&cad.armorLens&&cad.lensMaterial){
    plate.visible=led.visible=false;
    const normal=new THREE.Vector3().fromBufferAttribute(cad.armorLens.geometry.getAttribute("normal"),0);
    const mount=new THREE.Group();
    // Level the complete plate and support pair around its mounting point.
    // Keeping the donor's tilt tucks the top of the stencil behind the deck.
    mount.quaternion.setFromUnitVectors(normal,new THREE.Vector3(0,0,1));
    mount.position.set(0,.1342,.235).applyQuaternion(mount.quaternion).negate();
    socket.add(mount);
    const visible=addCad(mount,cad.armor,"cad-AM02-"+face,frame);
    registerArmorFace(visible,normal);
    visible.userData.armorSurface=true;
    const lens=addCad(mount,cad.armorLens,"cad-AM02-lens-"+face,cad.lensMaterial);
    Object.assign(lens.userData,{cadTeamLight:true,cadTeamColor:cad.color});
    if(cad.brackets)addCad(mount,cad.brackets,"cad-AH02-"+face);
  }else{
    registerArmorFace(plate, new THREE.Vector3(0, 0, 1));
    led.userData.armorLed=true;
    led.geometry.computeBoundingBox();
    led.userData.armorLedBounds=[led.geometry.boundingBox!];
  }
  chassis.add(socket);
}

function statusLamp(chassis:THREE.Group, cad:ConceptCad, y:number,z:number) {
  if(!cad.housing||!cad.diffuser)return;
  const mount=new THREE.Group();
  place(chassis,mount,0,y-.2095,z-.168);
  addCad(mount,cad.housing,"cad-LI01-housing");
  const material=cad.diffuser.material.clone();
  material.color.setHex(cad.color);material.emissive.setHex(cad.color);material.emissiveIntensity=.65;
  const diffuser=addCad(mount,cad.diffuser,"cad-LI01-emitter",material);
  Object.assign(diffuser.userData,{cadTeamLight:true,cadTeamColor:cad.color,cadStatusLight:true});
}

// Both photographed reference chassis use independently steered wheel modules.
function wheels(root: THREE.Group, chassis: THREE.Group, heavy: boolean, cad:ConceptCad) {
  const r = heavy ? .100 : .079;
  const w = heavy ? .092 : .060;
  let slot = 0;
  for (const xSign of [-1, 1]) for (const zSign of [-1, 1]) {
    const i = ++slot;
    const x = xSign * (heavy ? .235 : .196);
    const z = zSign * (heavy ? .165 : .178);
    const wheel = new THREE.Group();
    wheel.name = "wheel-" + i;
    const steering = new THREE.Group();
    steering.name = "steer-" + i;
    place(root, steering, x, r, z);
    steering.add(wheel);
    // Visible circular carrier and separate upright supports, based on the
    // team photos; these are conceptual housings, not reconstructed CAD.
    if(!heavy&&cad.steeringPlate){
      const plate=addCad(steering,cad.steeringPlate,"cad-steering-plate");
      plate.position.y=r+.008;
    }else ring(chassis, heavy ? .043 : .035, .030, x, r * 2 + .01, z);
    if (heavy) {
      ring(steering, .035, .018, 0, r + .007, 0, edge);
      for (const side of [-1, 1])
        block(steering, [.012, r * .81, .028], side*(w/2-.006), r*.48, 0, edge);
    }
    wheel.userData.rollRadius = r;
    wheel.rotation.order = "YXZ";
    ring(wheel, r - .004, w, 0, 0, 0, rubber).rotation.z = Math.PI / 2;
    for (const direction of [-1, 1]) {
      if(!heavy&&cad.hub&&direction===xSign){
        const hub=addCad(wheel,cad.hub,"cad-wheel-hub");
        hub.position.x=direction*(w/2-.0115);
        hub.rotation.y=direction===1?Math.PI:0;
        continue;
      }
      const hub = ring(wheel, r * .64, .010, direction * (w / 2 + .001), 0, 0);
      hub.rotation.z = Math.PI / 2;
      ring(wheel, r * .35, .013, direction * (w / 2 + .009), 0, 0, edge).rotation.z = Math.PI / 2;
      if (direction !== xSign) continue;
      for (let j = 0; j < 6; j++) {
        const a = j * Math.PI / 3;
        block(wheel,[.004,.006,.006],direction * (w/2+.009),r*.48*Math.sin(a),r*.48*Math.cos(a),edge).rotation.x=a;
      }
    }
    for (let j = 0; j < 16; j++) {
      const a = j * Math.PI / 8;
      block(wheel, [w * .93, .008, .018], 0, (r - .004) * Math.cos(a), (r - .004) * Math.sin(a), rubber).rotation.x = a;
    }
  }
  return r;
}

function optics(group: THREE.Group, x: number, y: number, z: number, width: number) {
  faceted(group, width + .019, .055, .036, x, y, z, frame);
  faceted(group, width, .032, .010, x, y, z - .021, glass);
  for (const dx of [-width * .30, width * .30])
    block(group, [.009, .017, .004], x + dx, y, z - .027, edge);
}

function visualHead(pitch: THREE.Group) {
  const shell = new THREE.Group();
  shell.name = "visual-pitch";
  pitch.userData.visualTilt = shell;
  pitch.add(shell);
  return shell;
}

function anchors(top: THREE.Group, pitch: THREE.Group, x: number, y: number, z: number, length: number) {
  const eye = new THREE.Object3D(), effect = new THREE.Object3D();
  eye.name = "driver-eye";
  effect.name = "weapon-muzzle";
  place(top, eye, x, y, z);
  place(pitch, effect, 0, 0, -length);
}

function heavy(chassis: THREE.Group, root: THREE.Group, cad:ConceptCad) {
  faceted(chassis, .475, .122, .507, 0, .143, 0, frame, .054);
  faceted(chassis, .517, .078, .515, 0, .224, 0, edge, .028);
  faceted(chassis, .456, .088, .473, 0, .271, .018, shell, .034);
  for (const x of [-1, 1]) {
    for (const z of [-1, 1]) {
      faceted(chassis, .117, .073, .141, x*.231, .223, z*.171, shell, .018).rotation.x=z*.13;
      brace(chassis, [x*.215,.223,z*.16], [x*.168,.123,z*.17], .025);
    }
    for (let n = 0; n < 6; n++)
      block(chassis, [.064,.014,.009],x*.145,.317,.061+n*.022,frame);
  }
  for (let i = 0; i < 4; i++)
    armor(chassis, i, i % 2 ? .188 : .232, .174, i % 2 ? .273 : .270, cad);
  statusLamp(chassis,cad,.286,.212);
  ring(chassis, .123, .033, 0, .329, 0);
  const gimbal = new THREE.Group();
  gimbal.name = "gimbal";
  place(root, gimbal, 0, .353, 0);
  ring(gimbal, .103, .035, 0, .007, 0, frame);
  faceted(gimbal, .312, .102, .284, 0, .063, .042, shell, .036);
  faceted(gimbal, .279, .043, .227, 0, .13, .065, edge, .020);
  for (const x of [-.131,.131]) {
    faceted(gimbal,.052,.107,.188,x,.104,.012,frame,.023);
    for (let n=0; n<5; n++)
      block(gimbal,[.037,.010,.009],x,.161,.045+n*.018,shell);
  }
  optics(gimbal,.104,.125,-.088,.052);
  const pitch = new THREE.Group();
  pitch.name = "weapon-pitch";
  place(gimbal, pitch, -.068, .109, -.011);
  const pod=visualHead(pitch);
  faceted(pod, .128, .121, .167, 0, 0, -.056, frame, .024);
  faceted(pod, .093, .076, .074, 0, .008, -.143, shell, .012);
  faceted(pod, .067, .051, .014, 0, .006, -.181, glass, .008);
  anchors(gimbal, pitch, .104, .125, -.119, .190);
}

function sentry(chassis: THREE.Group, root: THREE.Group, cad:ConceptCad) {
  faceted(chassis, .413, .085, .414, 0, .103, 0, frame, .029);
  faceted(chassis, .434, .083, .407, 0, .176, .007, shell, .025);
  for (const x of [-1, 1]) {
    for (const z of [-1, 1]) {
      faceted(chassis,.101,.056,.120,x*.179,.186,z*.177,edge,.016).rotation.y=x*z*.16;
      brace(chassis,[x*.105,.197,z*.109],[x*.187,.149,z*.174],.019);
    }
    brace(chassis, [x*.127,.211,.098], [x*.049,.450,.052], .034);
    brace(chassis, [x*.122,.213,-.095], [x*.062,.392,-.042], .022, shell);
  }
  for (let i=0;i<4;i++)armor(chassis,i,i%2?.151:.205,.120,i%2?.220:.222,cad);
  statusLamp(chassis,cad,.229,.153);
  faceted(chassis,.151,.229,.170,0,.313,.013,frame,.017);
  for(let i=0;i<8;i++)block(chassis,[.097,.008,.006],0,.245+i*.016,-.074,shell);
  faceted(chassis,.165,.062,.134,0,.463,.011,shell,.014);
  ring(chassis,.077,.022,0,.503,0);
  const gimbal = new THREE.Group();
  gimbal.name = "gimbal";
  place(root,gimbal,0,.527,0);
  ring(gimbal,.069,.044,0,.006,0,edge);
  for(const x of [-.084,.084]){
    brace(gimbal,[x*.50,.014,.059],[x,.110,.022],.030);
    faceted(gimbal,.056,.139,.143,x,.145,.019,shell,.019);
    faceted(gimbal,.042,.081,.098,x*1.13,.168,.016,edge,.013);
  }
  faceted(gimbal,.202,.069,.163,0,.223,.034,frame,.016);
  optics(gimbal,0,.217,-.058,.125);
  const pitch = new THREE.Group();
  pitch.name = "weapon-pitch";
  place(gimbal,pitch,0,.134,-.015);
  const pod=visualHead(pitch);
  faceted(pod,.119,.103,.118,0,0,-.024,shell,.016);
  optics(pod,0,.011,-.085,.083);
  anchors(gimbal,pitch,0,.217,-.094,.121);
}

export function createRobotConcept(kind: "hero" | "sentry", assets?:ReadonlyMap<string,THREE.Group>, team:"red"|"blue"="red") {
  const infantry=assets?.get("04"), shared=assets?.get("common");
  const armorLens=cadMesh(infantry,"base-armor-pos-z-team");
  const color=team==="red"?0xff4147:0x236aff;
  const lensMaterial=armorLens?.material.clone();
  if(lensMaterial){
    lensMaterial.color.setHex(color);lensMaterial.emissive.setHex(color);lensMaterial.emissiveIntensity=.65;
  }
  const cad:ConceptCad={
    armor:cadMesh(infantry,"base-armor-pos-z-panel"),armorLens,lensMaterial,color,
    brackets:cadMesh(shared,"armor-brackets"),
    housing:cadMesh(infantry,"base-status-lamp-housing"),diffuser:cadMesh(infantry,"base-status-lamp-emitter"),
    hub:cadMesh(shared,"sentry-wheel-hub"),steeringPlate:cadMesh(shared,"sentry-steering-plate"),
  };
  const root = new THREE.Group(), chassis = new THREE.Group();
  root.userData = {driveable: true, conceptAppearance: true};
  chassis.name="chassis";
  root.add(chassis);
  root.userData.wheelRadius = wheels(root, chassis, kind === "hero",cad);
  if (kind === "hero") heavy(chassis, root,cad);
  else sentry(chassis, root,cad);
  return root;
}
