import * as THREE from "three";

type ViewPart={node:THREE.Group;reference:THREE.Object3D;axis:THREE.Vector3};
const visualParts=new WeakMap<THREE.Object3D,{upper:THREE.Group;reference:THREE.Object3D;wheels:ViewPart[]}>();
const candidates=["base","upper","wheel-1","wheel-2","wheel-3","wheel-4"] as const;

function sourcePart(name:string) {
  return candidates.find(part=>name===part||name.startsWith(part+"-"));
}

// Only the displayed exterior is sourced from STEP. Match identity, training
// parameters, hit volumes and simulation nodes remain independent of the CAD.
export function installInfantryAppearance(robot:THREE.Group,asset:THREE.Group,team:"red"|"blue") {
  const reference=robot.getObjectByName("gimbal");
  if(!reference)throw new Error("Infantry appearance requires the existing training rig");
  const previous:THREE.Mesh[]=[];
  const simulatedWheels:THREE.Object3D[]=[];
  robot.traverse(o=>{
    if(o.name.startsWith("wheel-"))simulatedWheels.push(o);
    if(o instanceof THREE.Mesh&&!o.userData.hitPlate)previous.push(o);
  });
  asset.updateWorldMatrix(true,true);
  const visual=new THREE.Group();visual.name="cad-infantry-appearance";
  const assembly=new Map<string,THREE.Group>(candidates.map(id=>[id,new THREE.Group()]));
  const sharedAppearanceMaterial=new Map<THREE.Material,THREE.Material>();
  asset.traverse(o=>{
    if(!(o instanceof THREE.Mesh))return;
    const part=sourcePart(o.name),group=part&&assembly.get(part);
    if(!group||Array.isArray(o.material))return;
    const source=o.material as THREE.Material;
    let material=source;
    if(o.name.endsWith("-team")&&source instanceof THREE.MeshStandardMaterial){
      let tinted=sharedAppearanceMaterial.get(source);
      if(!tinted){
        const led=source.clone(),color=team==="blue"?0x236aff:0xff4147;
        led.color.setHex(color);led.emissive.setHex(color);led.emissiveIntensity=.65;tinted=led;
        sharedAppearanceMaterial.set(source,tinted);
      }
      material=tinted;
    }
    const node=new THREE.Mesh(o.geometry,material);
    node.name="cad-"+o.name;
    node.matrix.copy(o.matrixWorld);node.matrix.decompose(node.position,node.quaternion,node.scale);
    // Display meshes are not collision or simulation geometry.
    node.raycast=THREE.Object3D.prototype.raycast;
    if(o.name.endsWith("-team")){
      node.userData.cadTeamLight=true;
      node.userData.cadTeamColor=team==="blue"?0x236aff:0xff4147;
    }
    group.add(node);
  });
  for(const part of candidates)if(!assembly.get(part)!.children.length)throw new Error("CAD infantry exterior is missing "+part);
  const base=assembly.get("base")!,upper=assembly.get("upper")!;
  const chassisBounds=new THREE.Box3().setFromObject(base);
  for(const part of candidates.slice(2))chassisBounds.union(new THREE.Box3().setFromObject(assembly.get(part)!));
  const center=chassisBounds.getCenter(new THREE.Vector3());
  center.y=chassisBounds.min.y;
  visual.position.copy(center).negate();
  upper.position.set(center.x,0,center.z);
  for(const child of upper.children)child.position.sub(upper.position);
  visual.add(base,upper);
  const unused=[...simulatedWheels],wheels:ViewPart[]=[];
  for(const part of candidates.slice(2)){
    const group=assembly.get(part)!;
    const bounds=new THREE.Box3().setFromObject(group),position=bounds.getCenter(new THREE.Vector3());
    let selected=0,best=Infinity;
    for(let i=0;i<unused.length;i++){
      const d=(position.x-center.x-unused[i].position.x)**2+(position.z-center.z-unused[i].position.z)**2;
      if(d<best){best=d;selected=i;}
    }
    const driver=unused.splice(selected,1)[0];
    if(!driver)throw new Error("CAD infantry visual wheel has no simulation counterpart");
    const size=bounds.getSize(new THREE.Vector3());
    // Training-only cosmetic rotation. This does not infer physical steering.
    const axis=size.x<size.z*.82?new THREE.Vector3(1,0,0):size.z<size.x*.82?new THREE.Vector3(0,0,1):new THREE.Vector3(Math.sign(position.x-center.x)||1,0,Math.sign(position.z-center.z)||1).normalize();
    group.position.copy(position);
    for(const child of group.children)child.position.sub(position);
    visual.add(group);wheels.push({node:group,reference:driver,axis});
  }
  // Keep synthetic collision proxies and the simulation rig, but do not draw the
  // superseded visible body. Plate nodes remain raycastable and retain metadata.
  for(const o of previous)if(!o.userData.armorLed)o.visible=false;
  robot.traverse(o=>{
    if(!(o instanceof THREE.Mesh)||!o.userData.hitPlate)return;
    const wasPlate=!!o.userData.armorSurface,wasLight=!!o.userData.armorLed;
    if(wasPlate||wasLight)o.visible=false;
    if(wasLight)o.userData.legacyAppearanceLightSuppressed=true;
  });
  robot.add(visual);
  visualParts.set(robot,{upper,reference,wheels});
}

// One state input for the default and CAD displays. Suppressed legacy meshes
// can remain as training proxies without displaying a second light.
export function setRobotAppearanceLight(robot:THREE.Object3D,active:boolean) {
  robot.traverse(object=>{
    if(!(object instanceof THREE.Mesh)||!(object.material instanceof THREE.MeshStandardMaterial))return;
    const cad=object.userData.cadTeamLight===true;
    if(!cad&&!object.userData.armorLed)return;
    const lit=active&&!object.userData.legacyAppearanceLightSuppressed;
    const color=cad?object.userData.cadTeamColor:(robot.userData.team==="blue"?0x236aff:0xff232a);
    object.material.emissiveIntensity=lit?(cad?.65:.9):0;
    object.material.color.setHex(lit?color:0x242830);
  });
}

export function updateInfantryAppearance(robot:THREE.Object3D) {
  const part=visualParts.get(robot);
  if(!part)return;
  part.upper.rotation.y=part.reference.rotation.y;
  for(const wheel of part.wheels)wheel.node.quaternion.setFromAxisAngle(wheel.axis,wheel.reference.rotation.x);
}
