import * as THREE from "three";
import {territoryStatus,type Match} from "./rmuc-3d-match";
import {ARENA_ZONES,zonesAtPosition} from "./rmuc-3d-zones";
import type {ArenaTerrain} from "./rmuc-3d-terrain";

function label(group:THREE.Group){
    const canvas=document.createElement("canvas");canvas.width=480;canvas.height=96;
    const ctx=canvas.getContext("2d")!;
    const texture=new THREE.CanvasTexture(canvas);texture.colorSpace=THREE.SRGBColorSpace;
    const material=new THREE.SpriteMaterial({map:texture,depthTest:false,depthWrite:false,toneMapped:false});
    const sprite=new THREE.Sprite(material);sprite.renderOrder=20;group.add(sprite);
    let previous="";
    return {sprite,draw(text:string,color:string){
      const key=text+color;if(key===previous)return;previous=key;
      ctx.clearRect(0,0,480,96);ctx.beginPath();ctx.fillStyle="#101715ed";ctx.roundRect(5,5,470,86,14);ctx.fill();
      ctx.strokeStyle=color;ctx.lineWidth=5;ctx.strokeRect(8,8,464,80);
      ctx.fillStyle="#ffffff";ctx.textAlign="center";ctx.textBaseline="middle";ctx.font="bold 36px sans-serif";ctx.fillText(text,240,48,452);
      texture.needsUpdate=true;
    },dispose(){material.dispose();texture.dispose();}};
  }
function scale(sprite:THREE.Sprite,camera:THREE.PerspectiveCamera,height:number,pixels=24){
    const distance=camera.position.distanceTo(sprite.position);
    const h=2*distance*Math.tan(THREE.MathUtils.degToRad(camera.fov/2))*pixels/Math.max(1,height);
    sprite.scale.set(h*5,h,1);
  }
// Match annotations stay attached to field locations; only active territory
// changes or nearby structures need a label during normal play.
export function createTerritoryMatchVisuals(scene:THREE.Scene,terrain:ArenaTerrain){
  const group=new THREE.Group();scene.add(group);
  const labels=ARENA_ZONES.filter(z=>z.kind==="base"||z.kind==="outpost").map(zone=>{
    const tag=label(group),[x,z]=zone.goal;
    tag.sprite.position.set(x,terrain.heightAt(x,z)+2.1,z);
    tag.sprite.visible=false;
    return {zone,tag};
  });
  return {update(match:Match,camera:THREE.PerspectiveCamera,height:number,visible:boolean){
    for(const {zone,tag} of labels){
      const kind=zone.kind==="base"?"base":"outpost",area=territoryStatus(match,zone.team,kind);
      tag.sprite.visible=visible&&(area.contested||area.progress>0||area.controller!==zone.team||camera.position.distanceTo(tag.sprite.position)<8);
      if(!tag.sprite.visible)continue;
      const name=(zone.team==="red"?"红侧":"蓝侧")+(kind==="base"?"基地阵地":"前哨阵地");
      const owner=(area.controller==="red"?"红":"蓝")+"方"+(area.full?"完全控制":"临时控制");
      const state=area.contested?"争夺暂停":area.progress>0?(area.progress/10).toFixed(1)+"/5秒":owner;
      tag.draw(name+" · "+state,area.contested?"#ffcc55":area.controller==="red"?"#ff7777":"#70baff");
      scale(tag.sprite,camera,height,25);
    }
  },dispose(){group.removeFromParent();for(const {tag} of labels)tag.dispose();}};
}

// Teaching overlays are render-only, never added to terrain, hit or navigation roots.
export function createTerritoryTeachingVisuals(scene:THREE.Scene,terrain:ArenaTerrain,red:THREE.Object3D,blue:THREE.Object3D){
  const group=new THREE.Group();scene.add(group);
  const boundaries=ARENA_ZONES.filter(z=>z.id==="blue-central"||z.id==="blue-outpost").map(zone=>{
    const vertices:number[]=[];
    const polygon=zone.polygon;
    for(let i=0;i<polygon.length;i++){
      const a=polygon[i],b=polygon[(i+1)%polygon.length],dx=b[0]-a[0],dz=b[1]-a[1],length=Math.hypot(dx,dz),n=Math.max(1,Math.ceil(length/.15));
      const nx=-dz/length*.045,nz=dx/length*.045;
      const point=(t:number,side:number)=>{
        const x=a[0]+dx*t+nx*side,z=a[1]+dz*t+nz*side;
        return [x,THREE.MathUtils.clamp(terrain.heightAt(x,z),zone.height[0],zone.height[1])+.035,z];
      };
      for(let j=0;j<n;j++){
        const a0=point(j/n,-1),a1=point(j/n,1),b0=point((j+1)/n,-1),b1=point((j+1)/n,1);
        vertices.push(...a0,...a1,...b0,...a1,...b1,...b0);
      }
    }
    const geometry=new THREE.BufferGeometry();
    geometry.setAttribute("position",new THREE.Float32BufferAttribute(vertices,3));
    const material=new THREE.MeshBasicMaterial({color:0x54b4ff,side:THREE.DoubleSide,depthWrite:false,transparent:true,opacity:.88,toneMapped:false});
    const mesh=new THREE.Mesh(geometry,material);group.add(mesh);
    return {zone,mesh};
  });
  const robotLabels=[{robot:red,color:"#ff7777",tag:label(group)},{robot:blue,color:"#70baff",tag:label(group)}];
  const zoneLabels=boundaries.map(({zone})=>{
    const tag=label(group),[x,z]=zone.goal,central=zone.id==="blue-central";
    tag.sprite.position.set(x+(central?-.5:.65),terrain.heightAt(x,z)+1.25,z+(central?-.65:.65));
    tag.draw(central?"中央高地增益点":"前哨站增益点","#70baff");
    return tag;
  });
  const direction=new THREE.Mesh(new THREE.ConeGeometry(.14,.28,3),new THREE.MeshBasicMaterial({color:0xf4cb65,depthTest:false,depthWrite:false,toneMapped:false}));
  direction.renderOrder=23;group.add(direction);direction.visible=false;
  const target=new THREE.Mesh(new THREE.RingGeometry(.22,.32,32),new THREE.MeshBasicMaterial({color:0xf4cb65,side:THREE.DoubleSide,depthWrite:false,toneMapped:false}));
  target.rotation.x=-Math.PI/2;target.visible=false;group.add(target);
  const offset=new THREE.Vector3(),forward=new THREE.Vector3(),goalDirection=new THREE.Vector3();
  return {visible(value:boolean){group.visible=value;},update(match:Match,camera:THREE.PerspectiveCamera,height:number,driving:THREE.Object3D|undefined,practice:{target:THREE.Vector3;practice:boolean;done:boolean}){
    const area=territoryStatus(match,"blue","outpost"),color=area.contested?"#ffcc55":area.controller==="red"?"#ff7777":"#70baff";
    for(const {mesh,zone} of boundaries){
      const redInside=zonesAtPosition(red.position).includes(zone.id),blueInside=zonesAtPosition(blue.position).includes(zone.id);
      const tint=area.contested?(redInside&&blueInside?"#ffcc55":redInside?"#ff7777":blueInside?"#70baff":"#ffcc55"):color;
      mesh.material.color.set(tint);mesh.material.opacity=area.full?.88:.62;
    }
    for(const {robot,color,tag} of robotLabels){
      const state=match.robots.find(r=>r.id===robot.name);
      tag.sprite.visible=robot!==driving&&!!state&&state.hp>0;
      if(!tag.sprite.visible||!state)continue;
      tag.sprite.position.copy(robot.position);tag.sprite.position.y+=.85;
      tag.draw((robot===red?"红方":"蓝方")+"步兵",color);
      scale(tag.sprite,camera,height,22);tag.sprite.scale.x*=.65;
    }
    for(const tag of zoneLabels){tag.sprite.visible=!driving;scale(tag.sprite,camera,height,22);}
    const local=!!driving&&practice.practice;
    if(local){
      const dist=1.6, h=dist*Math.tan(THREE.MathUtils.degToRad(camera.fov/2));
      direction.position.copy(camera.position).add(offset.set(0,.60*h,-dist).applyQuaternion(camera.quaternion));
      camera.getWorldDirection(forward);forward.y=0;forward.normalize();
      goalDirection.copy(practice.target).sub(driving.position);goalDirection.y=0;
      const angle=Math.atan2(forward.x*goalDirection.z-forward.z*goalDirection.x,forward.dot(goalDirection));
      direction.quaternion.copy(camera.quaternion).multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0,0,1),angle));
      direction.scale.setScalar(.48);direction.visible=!practice.done&&goalDirection.lengthSq()>.09&&!area.progressing;
    }else{
      direction.visible=false;
    }
    target.visible=practice.practice&&!practice.done;
    target.position.copy(practice.target);target.position.y+=.12;
  },dispose(){
    group.removeFromParent();
    for(const {mesh} of boundaries){mesh.geometry.dispose();mesh.material.dispose();}
    for(const {tag} of robotLabels)tag.dispose();
    for(const tag of zoneLabels)tag.dispose();
    for(const m of [target,direction]){m.geometry.dispose();m.material.dispose();}
  }};
}
