import * as THREE from "three";
import {territoryStatus,zoneActivated,type Match} from "./rmuc-3d-match";
import {ARENA_ZONES} from "./rmuc-3d-zones";
import type {OutpostTopic} from "./rmuc-textbook";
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

function createTeachingEmphasis(otherRobots:readonly THREE.Object3D[]){
  // Preserve the geometry, originals, and all collision/referee state.
  // Reuse one muted material per original only while this teaching layer is visible.
  const originalMaterials=new Map<THREE.Mesh,THREE.Material|THREE.Material[]>();
  const mutedMaterials=new Map<THREE.Material,THREE.Material>();
  function emphasis(visible:boolean){
    if(visible&&originalMaterials.size===0){
      const mute=(material:THREE.Material)=>{
        let copy=mutedMaterials.get(material);
        if(!copy){
          copy=material.clone();mutedMaterials.set(material,copy);
          if("color" in copy&&copy.color instanceof THREE.Color)copy.color.lerp(new THREE.Color(0x777f83),.6).multiplyScalar(.8);
          if("emissiveIntensity" in copy&&typeof copy.emissiveIntensity==="number")copy.emissiveIntensity*=.35;
        }
        return copy;
      };
      for(const robot of otherRobots)robot.traverse(node=>{
        if(node instanceof THREE.Mesh){
          originalMaterials.set(node,node.material);
          node.material=Array.isArray(node.material)?node.material.map(mute):mute(node.material);
        }
      });
    }else if(!visible){
      for(const [mesh,material] of originalMaterials)mesh.material=material;
      originalMaterials.clear();
      for(const material of mutedMaterials.values())material.dispose();
      mutedMaterials.clear();
    }
  }
  return emphasis;
}

function teachingZone(group:THREE.Group,terrain:ArenaTerrain,zone:typeof ARENA_ZONES[number],color:number,edge:number){
    const {fill,outline}=terrain.zoneSurface(zone);
    const geometry=new THREE.BufferGeometry(),lineGeometry=new THREE.BufferGeometry();
    geometry.setAttribute("position",new THREE.Float32BufferAttribute(fill,3));
    lineGeometry.setAttribute("position",new THREE.Float32BufferAttribute(outline,3));
    const material=new THREE.MeshBasicMaterial({color:color,side:THREE.DoubleSide,depthWrite:false,transparent:true,opacity:.28,toneMapped:false,polygonOffset:true,polygonOffsetFactor:-2,polygonOffsetUnits:-2});
    const mesh=new THREE.Mesh(geometry,material);
    const line=new THREE.LineSegments(lineGeometry,new THREE.LineBasicMaterial({color:edge,transparent:true,opacity:.9,depthWrite:false,toneMapped:false}));
    group.add(mesh,line);
    const [x,z]=zone.goal;
    return {zone,mesh,line,anchor:new THREE.Vector3(x,terrain.heightAt(x,z)+.015,z)};
}

// Teaching overlays are render-only, never added to terrain, hit or navigation roots.
export function createTerritoryTeachingVisuals(scene:THREE.Scene,terrain:ArenaTerrain,red:THREE.Object3D,blue:THREE.Object3D,host:HTMLElement,outpost:THREE.Object3D|undefined,otherRobots:readonly THREE.Object3D[]){
  const group=new THREE.Group();scene.add(group);
  const emphasis=createTeachingEmphasis(otherRobots);
  const boundaries=ARENA_ZONES.filter(z=>z.id==="blue-central"||z.id==="blue-outpost").map(zone=>{
    return teachingZone(group,terrain,zone,0x61b7ff,0x91d3ff);
  });
  const markers=[{robot:red,color:0xff7777},{robot:blue,color:0x70baff}].map(item=>{
    const ring=new THREE.Mesh(new THREE.RingGeometry(.38,.43,48),new THREE.MeshBasicMaterial({color:item.color,side:THREE.DoubleSide,depthWrite:false,toneMapped:false}));
    ring.rotation.x=-Math.PI/2;ring.visible=false;group.add(ring);
    return {...item,ring};
  });
  const ns="http://www.w3.org/2000/svg",overlay=document.createElementNS(ns,"svg");
  overlay.classList.add("rmuc-teaching-annotations");overlay.setAttribute("aria-hidden","true");host.appendChild(overlay);
  const names=["中央高地增益点","前哨站增益点","前哨站建筑"];
  const tags=names.map(name=>{
    const node=document.createElementNS(ns,"g"),line=document.createElementNS(ns,"line"),dot=document.createElementNS(ns,"circle"),text=document.createElementNS(ns,"text");
    line.setAttribute("stroke","#b4d8f1");line.setAttribute("stroke-width","1");
    dot.setAttribute("r","2");dot.setAttribute("fill","#b4d8f1");
    text.textContent=name;node.append(line,dot,text);overlay.append(node);
    return {node,line,dot,text,name};
  });
  const building=outpost?new THREE.Box3().setFromObject(outpost).getCenter(new THREE.Vector3()):null;
  const robotBounds=[red,blue,...otherRobots].map(robot=>{
    const box=new THREE.Box3().setFromObject(robot),size=box.getSize(new THREE.Vector3());
    return {robot,radius:Math.hypot(size.x,size.z)/2,height:size.y,bottom:box.min.y-robot.position.y};
  });
  function layout(camera:THREE.PerspectiveCamera,topic:OutpostTopic,driving:boolean){
    const width=host.clientWidth,height=host.clientHeight;
    overlay.setAttribute("viewBox",`0 0 ${width} ${height}`);
    const project=(p:THREE.Vector3)=>{const v=p.clone().project(camera);return {x:(v.x+1)*width/2,y:(1-v.y)*height/2,z:v.z};};
    const obstacles=robotBounds.map(({robot,radius,height:bodyHeight,bottom})=>{
      const p=robot.position;
      const corners=[-1,1].flatMap(dx=>[-1,1].flatMap(dz=>[0,bodyHeight].map(dy=>project(new THREE.Vector3(p.x+dx*radius,p.y+bottom+dy,p.z+dz*radius)))));
      const xs=corners.map(v=>v.x),ys=corners.map(v=>v.y);
      return {x:Math.min(...xs)-4,y:Math.min(...ys)-4,w:Math.max(...xs)-Math.min(...xs)+8,h:Math.max(...ys)-Math.min(...ys)+8};
    });
    const placed=[...obstacles];
    const anchors=[...boundaries.map(b=>b.anchor),building];
    for(const [i,tag] of tags.entries()){
      const anchor=anchors[i];tag.node.style.display="none";
      if(driving||!anchor||i===2&&topic!=="field"&&topic!=="building"||topic==="activation"&&i!==0)continue;
      const p=project(anchor),w=tag.name.length*13+8,h=18;
      if(p.z< -1||p.z>1||p.x<0||p.x>width||p.y<0||p.y>height)continue;
      const candidates=[[12,-32],[-w-12,-32],[12,16],[-w-12,16],[12,-58],[-w-12,-58]];
      const rect=candidates.map(([dx,dy])=>({x:p.x+dx,y:p.y+dy,w,h})).find(r=>r.x>=4&&r.y>=4&&r.x+r.w<=width-4&&r.y+r.h<=height-4&&!placed.some(o=>r.x<o.x+o.w&&r.x+r.w>o.x&&r.y<o.y+o.h&&r.y+r.h>o.y));
      if(!rect)continue;
      placed.push(rect);tag.node.style.display="";
      const endX=rect.x>p.x?rect.x-3:rect.x+rect.w+3,endY=rect.y+h/2;
      for(const [key,value] of Object.entries({x1:p.x,y1:p.y,x2:endX,y2:endY}))tag.line.setAttribute(key,String(value));
      tag.dot.setAttribute("cx",String(p.x));tag.dot.setAttribute("cy",String(p.y));
      tag.text.setAttribute("x",String(rect.x+3));tag.text.setAttribute("y",String(rect.y+13));
    }
  }
  const direction=new THREE.Mesh(new THREE.ConeGeometry(.14,.28,3),new THREE.MeshBasicMaterial({color:0xf4cb65,depthTest:false,depthWrite:false,toneMapped:false}));
  direction.renderOrder=23;group.add(direction);direction.visible=false;
  const target=new THREE.Mesh(new THREE.RingGeometry(.22,.32,32),new THREE.MeshBasicMaterial({color:0xf4cb65,side:THREE.DoubleSide,depthWrite:false,toneMapped:false}));
  target.rotation.x=-Math.PI/2;target.visible=false;group.add(target);
  const offset=new THREE.Vector3(),forward=new THREE.Vector3(),goalDirection=new THREE.Vector3();
  return {visible(value:boolean){group.visible=value;overlay.style.display=value?"":"none";emphasis(value);},update(match:Match,camera:THREE.PerspectiveCamera,_height:number,driving:THREE.Object3D|undefined,practice:{target:THREE.Vector3;practice:boolean;done:boolean},topic:OutpostTopic){
    const area=territoryStatus(match,"blue","outpost");
    for(const {zone,mesh,line} of boundaries)mesh.visible=line.visible=topic!=="activation"||zone.kind==="central";
    for(const {robot,ring} of markers){
      const state=match.robots.find(r=>r.id===robot.name);
      ring.visible=robot!==driving&&!!state&&boundaries.some(({zone})=>zoneActivated(match,state,zone.id));
      ring.position.copy(robot.position);ring.position.y+=.025;
    }
    layout(camera,topic,!!driving);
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
    emphasis(false);group.removeFromParent();overlay.remove();
    for(const {mesh,line} of boundaries)for(const item of [mesh,line]){item.geometry.dispose();item.material.dispose();}
    for(const m of [target,direction,...markers.map(m=>m.ring)]){m.geometry.dispose();m.material.dispose();}
  }};
}

// Render-only motion and direction cues from the same robot transform.
export function createBasicTeachingVisuals(scene:THREE.Scene,otherRobots:readonly THREE.Object3D[],terrain:ArenaTerrain,host:HTMLElement){
  const emphasis=createTeachingEmphasis(otherRobots);
  const group=new THREE.Group();scene.add(group);
  const supply=teachingZone(group,terrain,ARENA_ZONES.find(z=>z.id==="red-supply")!,0xe1be75,0xffdf91);
  supply.mesh.visible=supply.line.visible=false;
  const tag=document.createElement("span");tag.className="rmuc-resource-zone-label";tag.textContent="己方补给区";tag.hidden=true;host.appendChild(tag);
  const chassis=new THREE.ArrowHelper(new THREE.Vector3(0,0,-1),new THREE.Vector3(),1.1,0xe1be75,.18,.10);
  const weapon=new THREE.ArrowHelper(new THREE.Vector3(0,0,-1),new THREE.Vector3(),1.3,0x8bd9ff,.18,.10);
  group.add(chassis,weapon);
  const target=new THREE.Mesh(new THREE.RingGeometry(.46,.51,48),new THREE.MeshBasicMaterial({color:0xe1be75,side:THREE.DoubleSide,transparent:true,opacity:.85,depthWrite:false}));
  target.rotation.x=-Math.PI/2;group.add(target);
  const positions=new Float32Array(900),geometry=new THREE.BufferGeometry();
  geometry.setAttribute("position",new THREE.BufferAttribute(positions,3).setUsage(THREE.DynamicDrawUsage));
  const trail=new THREE.Line(geometry,new THREE.LineBasicMaterial({color:0xd9e4da,transparent:true,opacity:.8,depthWrite:false}));
  trail.frustumCulled=false;group.add(trail);
  return {visible(value:boolean,muted=false){group.visible=value;tag.hidden=true;emphasis(value&&muted);},update(robot:THREE.Object3D,goal:THREE.Vector3,path:readonly THREE.Vector3[],directions:boolean,showGoal:boolean,showRobot:boolean,showSupply=false,camera?:THREE.PerspectiveCamera){
    supply.mesh.visible=supply.line.visible=showSupply;tag.hidden=true;
    if(showSupply&&camera){const p=supply.anchor.clone().project(camera);if(p.z>=-1&&p.z<=1&&Math.abs(p.x)<.85&&Math.abs(p.y)<.85){tag.hidden=false;tag.style.left=`${(p.x+1)*50}%`;tag.style.top=`${(1-p.y)*50}%`;}}
    chassis.visible=weapon.visible=directions;trail.visible=directions&&path.length>1;target.visible=showGoal||showRobot;
    if(target.visible){target.position.copy(showRobot?robot.position:goal);target.position.y+=.035;target.scale.setScalar(showRobot?1.7:1);}
    if(directions){
      chassis.position.copy(robot.position);chassis.position.y+=.18;
      chassis.setDirection(new THREE.Vector3(0,0,-1).applyQuaternion(robot.getWorldQuaternion(new THREE.Quaternion())));
      const muzzle=robot.getObjectByName("weapon-muzzle");
      if(muzzle){weapon.position.copy(muzzle.getWorldPosition(new THREE.Vector3()));weapon.setDirection(new THREE.Vector3(0,0,-1).applyQuaternion(muzzle.getWorldQuaternion(new THREE.Quaternion())));}else weapon.visible=false;
      const points=path.slice(-300);points.forEach((v,i)=>{positions[i*3]=v.x;positions[i*3+1]=v.y+.035;positions[i*3+2]=v.z;});
      geometry.attributes.position.needsUpdate=true;geometry.setDrawRange(0,points.length);
    }
  },dispose(){emphasis(false);group.removeFromParent();tag.remove();for(const m of [supply.mesh,supply.line]){m.geometry.dispose();m.material.dispose();}chassis.dispose();weapon.dispose();target.geometry.dispose();target.material.dispose();geometry.dispose();trail.material.dispose();}};
}
