import * as THREE from "three";

const candidates=["base","upper","wheel-1","wheel-2","wheel-3","wheel-4"] as const;
const proxyMaterial=new THREE.MeshBasicMaterial();

function sourcePart(name:string) {
  return candidates.find(part=>name===part||name.startsWith(part+"-"));
}

// The proxies are intentionally game geometry, not engineering dimensions for
// armor, sensors or a physical launcher. Render meshes never enter the ray index.
function proxy(group:THREE.Group,bounds:THREE.Box3,name:string,plate=false) {
  const mesh=new THREE.Mesh(new THREE.BoxGeometry(...bounds.getSize(new THREE.Vector3()).toArray()),proxyMaterial);
  mesh.name=name;mesh.position.copy(bounds.getCenter(new THREE.Vector3()));mesh.visible=false;
  if(plate)mesh.userData={hitPlate:true,armorSurface:true};
  group.add(mesh);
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
  const color=team==="blue"?0x236aff:0xff4147;
  asset.traverse(o=>{
    if(!(o instanceof THREE.Mesh))return;
    const part=sourcePart(o.name),group=part&&parts.get(part);
    if(!group||Array.isArray(o.material))return;
    let material=o.material;
    if(material instanceof THREE.MeshStandardMaterial){
      let tinted=tintedMaterials.get(material);
      if(!tinted){
        const finish=material.clone();
        switch(material.name){
          case "frame": finish.color.setHex(0x35383e);finish.metalness=.65;finish.roughness=.42;break;
          case "light": finish.color.setHex(0x60646b);finish.metalness=.7;finish.roughness=.38;break;
          case "panel": finish.color.setHex(0x202328);finish.metalness=.3;finish.roughness=.67;break;
          case "wheel": finish.color.setHex(0x17191d);finish.metalness=.05;finish.roughness=.88;break;
          case "team": finish.color.setHex(color);finish.emissive.setHex(color);finish.emissiveIntensity=.65;break;
        }
        tinted=finish;tintedMaterials.set(material,tinted);
      }
      material=tinted;
    }
    const node=new THREE.Mesh(o.geometry,material);
    node.name="cad-"+o.name;
    node.matrix.copy(o.matrixWorld);node.matrix.decompose(node.position,node.quaternion,node.scale);
    node.raycast=THREE.Object3D.prototype.raycast;
    if(o.name.endsWith("-team"))node.userData={cadTeamLight:true,cadTeamColor:color};
    group.add(node);
  });
  for(const part of candidates)if(!parts.get(part)!.children.length)throw new Error("CAD infantry exterior is missing "+part);
  const base=parts.get("base")!,upper=parts.get("upper")!;
  const baseBounds=new THREE.Box3().setFromObject(base);
  const chassisBounds=baseBounds.clone();
  const upperBounds=new THREE.Box3().setFromObject(upper);
  for(const part of candidates.slice(2))chassisBounds.union(new THREE.Box3().setFromObject(parts.get(part)!));
  const origin=chassisBounds.getCenter(new THREE.Vector3());origin.y=chassisBounds.min.y;
  const footprint=chassisBounds.getSize(new THREE.Vector3());
  robot.userData={driveable:true,cadAppearance:true,width:footprint.x,depth:footprint.z,
    eyeHeight:upperBounds.max.y-origin.y+.025};
  base.name="chassis";
  placePart(base,origin,origin);robot.add(base);
  const localBase=baseBounds.clone().translate(origin.clone().negate());
  proxy(base,localBase,"cad-body-proxy");
  // Four simplified virtual side regions within the visible chassis envelope.
  // No full CAD triangles and no legacy plate locations participate in hits.
  for(const axis of ["x","z"] as const)for(const side of [-1,1]){
    const bounds=localBase.clone();
    const surface=side===1?bounds.max[axis]:bounds.min[axis];
    bounds.min[axis]=surface-.001;bounds.max[axis]=surface+.001;
    const other=axis==="x"?"z":"x";
    const inset=(bounds.max[other]-bounds.min[other])*.2;
    bounds.min[other]+=inset;bounds.max[other]-=inset;
    const height=bounds.max.y-bounds.min.y;
    bounds.min.y+=height*.2;bounds.max.y-=height*.2;
    proxy(base,bounds,"cad-game-plate-"+axis+"-"+side,true);
  }
  const pivot=new THREE.Vector3(origin.x,upperBounds.min.y,origin.z);
  upper.name="gimbal";placePart(upper,pivot,origin);robot.add(upper);
  const localUpper=upperBounds.clone().translate(pivot.clone().negate());
  proxy(upper,localUpper,"cad-upper-proxy");
  // Abstract virtual viewpoints/effect anchors, not physical calibration.
  const eye=new THREE.Object3D();eye.name="driver-eye";
  eye.position.set(0,localUpper.max.y+.025,localUpper.min.z-.025);upper.add(eye);
  const pitch=new THREE.Group();pitch.name="weapon-pitch";
  pitch.position.set(0,localUpper.getCenter(new THREE.Vector3()).y,0);upper.add(pitch);
  const effect=new THREE.Object3D();effect.name="weapon-muzzle";
  effect.position.z=Math.min(-.025,localUpper.min.z-.015);pitch.add(effect);
  for(const part of candidates.slice(2)){
    const wheel=parts.get(part)!;
    const bounds=new THREE.Box3().setFromObject(wheel),center=bounds.getCenter(new THREE.Vector3());
    const size=bounds.getSize(new THREE.Vector3());
    // Keep the previous cosmetic roll convention until source joint axes
    // are independently verified; this is not calibrated mechanical motion.
    const axis=size.x<size.z*.82?new THREE.Vector3(1,0,0):size.z<size.x*.82?new THREE.Vector3(0,0,1):new THREE.Vector3(Math.sign(center.x-origin.x)||1,0,Math.sign(center.z-origin.z)||1).normalize();
    const yaw=Math.atan2(-axis.z,axis.x);
    placePart(wheel,center,origin);
    const display=new THREE.Group();display.rotation.y=-yaw;
    for(const child of [...wheel.children])display.add(child);
    wheel.add(display);wheel.name=part;wheel.rotation.order="YXZ";wheel.rotation.y=yaw;
    wheel.userData.rollRadius=size.y/2;
    robot.userData.wheelRadius??=size.y/2;
    robot.add(wheel);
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
    object.material.color.setHex(active?color:0x242830);
  });
}
