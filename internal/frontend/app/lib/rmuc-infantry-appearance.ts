import * as THREE from "three";
import { registerArmorFace } from "./rmuc-armor-appearance.ts";

const wheelParts=["wheel-1","wheel-2","wheel-3","wheel-4"] as const;
const requiredParts=["base","upper",...wheelParts];
const candidates=[...requiredParts,"steer-1","steer-2","steer-3","steer-4"];
type WheelRig={axleYaw:number;steeringCenter?:[number,number,number]};
const proxyMaterial=new THREE.MeshBasicMaterial();

function sourcePart(name:string) {
  return candidates.find(part=>name===part||name.startsWith(part+"-"));
}

// The proxies are intentionally game geometry, not engineering dimensions for
// armor, sensors or a physical launcher. Render meshes never enter the ray index.
function proxy(group:THREE.Group,bounds:THREE.Box3,name:string) {
  const mesh=new THREE.Mesh(new THREE.BoxGeometry(...bounds.getSize(new THREE.Vector3()).toArray()),proxyMaterial);
  mesh.name=name;mesh.position.copy(bounds.getCenter(new THREE.Vector3()));mesh.visible=false;
  group.add(mesh);
}

// Recover the tilted virtual detector plane from the two visible CAD light strips.
function armorProxy(group:THREE.Group,panel:THREE.Mesh,light:THREE.Mesh) {
  const position=light.geometry.attributes.position,index=light.geometry.index!;
  const vertex=(i:number)=>new THREE.Vector3().fromBufferAttribute(position,index.getX(i)).applyMatrix4(light.matrix);
  const a=vertex(0),b=vertex(1),c=vertex(2);
  const normal=b.sub(a).cross(c.sub(a)).normalize();
  const right=new THREE.Vector3(0,1,0).cross(normal).normalize();
  const up=normal.clone().cross(right);
  const point=new THREE.Vector3(),rect=new THREE.Box2();
  const shell=panel.geometry.attributes.position;
  for(let i=0;i<shell.count;i++){
    point.fromBufferAttribute(shell,i).applyMatrix4(panel.matrix);
    rect.expandByPoint(new THREE.Vector2(point.dot(right),point.dot(up)));
  }
  const size=rect.getSize(new THREE.Vector2()),center=rect.getCenter(new THREE.Vector2());
  const detector=new THREE.Mesh(new THREE.PlaneGeometry(size.x-.006,size.y-.006),proxyMaterial);
  detector.name=panel.name.replace(/-panel$/,"-detector");
  detector.position.addScaledVector(right,center.x).addScaledVector(up,center.y).addScaledVector(normal,a.dot(normal));
  detector.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(right,up,normal));
  detector.visible=false;detector.userData={hitPlate:true,armorSurface:true,armorVisual:panel};
  panel.userData.armorSurface=true;
  const inverse=panel.matrix.clone().invert();
  registerArmorFace(panel,normal.clone().transformDirection(inverse),new THREE.Vector3(0,1,0).transformDirection(inverse));
  group.add(detector);
  return normal;
}

function placePart(group:THREE.Group,pivot:THREE.Vector3,origin:THREE.Vector3) {
  group.position.copy(pivot).sub(origin);
  for(const child of group.children)child.position.sub(pivot);
}

// Create the active CAD entity directly. It has no concealed procedural body,
// and the simulation drives the very same groups that render the CAD.
export function createCadInfantry(asset:THREE.Group,team:"red"|"blue") {
  asset.updateWorldMatrix(true,true);
  const robot=new THREE.Group();
  const parts=new Map<string,THREE.Group>(candidates.map(id=>[id,new THREE.Group()]));
  const tintedMaterials=new Map<THREE.Material,THREE.Material>();
  const lampMaterials=new Map<THREE.Material,THREE.Material>();
  const color=team==="blue"?0x236aff:0xff4147;
  asset.traverse(o=>{
    if(!(o instanceof THREE.Mesh))return;
    const part=sourcePart(o.name),group=part&&parts.get(part);
    if(!group||Array.isArray(o.material))return;
    const isStatusLamp=/^(base|upper)-status-lamp-emitter$/.test(o.name);
    const isLamp=isStatusLamp||/^base-armor-(neg|pos)-(x|z)-team$/.test(o.name);
    let material=o.material;
    if(material instanceof THREE.MeshStandardMaterial){
      const finishes=isLamp?lampMaterials:tintedMaterials;
      let tinted=finishes.get(material);
      if(!tinted){
        const finish=material.clone();
        switch(material.name){
          case "frame": finish.color.setHex(0x35383e);finish.metalness=.65;finish.roughness=.42;break;
          case "light": finish.color.setHex(0x60646b);finish.metalness=.7;finish.roughness=.38;break;
          case "panel": finish.color.setHex(0x202328);finish.metalness=.3;finish.roughness=.67;break;
          case "wheel": finish.color.setHex(0x17191d);finish.metalness=.05;finish.roughness=.88;break;
          case "status-lamp":
          case "team":
            finish.color.setHex(color);
            finish.emissive.setHex(isLamp?color:0);
            finish.emissiveIntensity=isLamp?.65:0;break;
        }
        tinted=finish;finishes.set(material,tinted);
      }
      material=tinted;
    }
    const node=new THREE.Mesh(o.geometry,material);
    node.name="cad-"+o.name;
    o.matrixWorld.decompose(node.position,node.quaternion,node.scale);node.updateMatrix();
    node.raycast=THREE.Object3D.prototype.raycast;
    if(isLamp)node.userData={cadTeamLight:true,cadTeamColor:color,cadStatusLight:isStatusLamp};
    group.add(node);
  });
  for(const part of requiredParts)if(!parts.get(part)!.children.length)throw new Error("CAD infantry exterior is missing "+part);
  const base=parts.get("base")!,upper=parts.get("upper")!;
  const baseBounds=new THREE.Box3().setFromObject(base);
  const chassisBounds=baseBounds.clone();
  const upperBounds=new THREE.Box3().setFromObject(upper);
  for(const [index,part] of wheelParts.entries()){
    const steer=parts.get("steer-"+(index+1))!;
    if(steer.children.length)baseBounds.union(new THREE.Box3().setFromObject(steer));
    chassisBounds.union(new THREE.Box3().setFromObject(parts.get(part)!));
  }
  chassisBounds.union(baseBounds);
  const origin=chassisBounds.getCenter(new THREE.Vector3());origin.y=chassisBounds.min.y;
  robot.userData={driveable:true,cadAppearance:true};
  base.name="chassis";
  placePart(base,origin,origin);robot.add(base);
  const coreBounds=baseBounds.clone().translate(origin.clone().negate());
  for(const axis of ["x","z"] as const)for(const side of ["neg","pos"] as const){
    const name="cad-base-armor-"+side+"-"+axis;
    const panel=base.getObjectByName(name+"-panel") as THREE.Mesh;
    const light=base.getObjectByName(name+"-team") as THREE.Mesh;
    panel.updateMatrix();light.updateMatrix();
    const normal=armorProxy(base,panel,light);
    // The central body ends behind the detector. The wheels retain their own
    // proxies rather than filling the entire space between the corners.
    const shell=new THREE.Box3().setFromBufferAttribute(panel.geometry.attributes.position as THREE.BufferAttribute).applyMatrix4(panel.matrix);
    if(normal[axis]>0)coreBounds.max[axis]=shell.min[axis];
    else coreBounds.min[axis]=shell.max[axis];
  }
  proxy(base,coreBounds,"cad-body-proxy");
  const pivot=new THREE.Vector3(origin.x,upperBounds.min.y,origin.z);
  upper.name="gimbal";placePart(upper,pivot,origin);robot.add(upper);
  const localUpper=upperBounds.clone().translate(pivot.clone().negate());
  const front=new THREE.Box3(),tiltBounds=new THREE.Box3(),point=new THREE.Vector3();
  for(const mesh of [...upper.children] as THREE.Mesh[]){
    if(mesh.name.includes("-exterior-"))continue;
    mesh.updateMatrix();
    const bounds=new THREE.Box3().setFromBufferAttribute(mesh.geometry.attributes.position as THREE.BufferAttribute).applyMatrix4(mesh.matrix);
    if(!mesh.userData.cadStatusLight)proxy(upper,bounds,mesh.name+"-proxy");
    if(mesh.name.startsWith("cad-upper-tilt-"))tiltBounds.union(bounds);
    const positions=mesh.geometry.attributes.position;
    for(let i=0;i<positions.count;i++){
      point.fromBufferAttribute(positions,i).applyMatrix4(mesh.matrix);
      if(point.z<=localUpper.min.z+.018)front.expandByPoint(point);
    }
  }

  const tilt=new THREE.Group();tilt.name="cad-upper-tilt";
  tilt.position.copy(tiltBounds.getCenter(new THREE.Vector3()));
  for(const mesh of [...upper.children])if(mesh.name.startsWith("cad-upper-tilt-")){
    mesh.position.sub(tilt.position);tilt.add(mesh);
  }
  upper.add(tilt);

  // Virtual observer and effect positions follow the visible exterior in the
  // game's existing forward frame. They are presentation anchors.
  const eye=new THREE.Object3D();eye.name="driver-eye";
  const face=front.getCenter(new THREE.Vector3());
  eye.position.set(face.x,face.y+.028,localUpper.min.z-.018);
  eye.position.sub(tilt.position);tilt.add(eye);
  const pitch=new THREE.Group();pitch.name="weapon-pitch";
  pitch.position.set(face.x,face.y,0);pitch.userData.visualTilt=tilt;upper.add(pitch);
  const effect=new THREE.Object3D();effect.name="weapon-muzzle";
  effect.position.z=localUpper.min.z-.006;pitch.add(effect);
  const rig=asset.userData.wheelRig as WheelRig[];
  for(const [index,part] of wheelParts.entries()){
    const wheel=parts.get(part)!;
    const bounds=new THREE.Box3().setFromObject(wheel),center=bounds.getCenter(new THREE.Vector3());
    const size=bounds.getSize(new THREE.Vector3()),{axleYaw,steeringCenter}=rig[index];
    const steer=parts.get("steer-"+(index+1))!;
    const mount=steeringCenter?new THREE.Vector3(...steeringCenter):origin;
    placePart(wheel,center,mount);
    const display=new THREE.Group();display.rotation.y=-axleYaw;
    for(const child of [...wheel.children])display.add(child);
    wheel.add(display);wheel.name=part;wheel.rotation.order="YXZ";wheel.rotation.y=axleYaw;
    wheel.userData.rollRadius=size.y/2;
    if(steeringCenter){
      steer.name="steer-"+(index+1);placePart(steer,mount,origin);steer.add(wheel);robot.add(steer);
    }else robot.add(wheel);

    // The training contact box remains in the original chassis footprint.
    const guard=new THREE.Group();guard.name="cad-wheel-contact";
    guard.position.copy(center).sub(origin);robot.add(guard);
    proxy(guard,bounds.clone().translate(center.negate()),"cad-"+part+"-proxy");
  }
  return robot;
}

export function setRobotAppearanceLight(robot:THREE.Object3D,active:boolean) {
  robot.traverse(object=>{
    if(!(object instanceof THREE.Mesh)||!(object.material instanceof THREE.MeshStandardMaterial))return;
    const cad=object.userData.cadTeamLight===true;
    if(!cad&&!object.userData.armorLed)return;
    const color=cad?object.userData.cadTeamColor:(robot.userData.team==="blue"?0x236aff:0xff232a);
    object.material.emissiveIntensity=active?(cad?.65:.9):0;
    object.material.color.setHex(active?color:object.userData.cadStatusLight?0xdcdfe0:0x242830);
  });
}
