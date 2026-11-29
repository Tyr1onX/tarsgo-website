import * as THREE from "three";

export const FIELD_HALF_X = 14;
export const FIELD_HALF_Z = 7.5;
export const PLAYER_RADIUS = .25;

type Surface = { mesh: THREE.Mesh; bounds: THREE.Box3 };
export type Occupant = { position: THREE.Vector3; radius: number };

export function insideField(x: number, z: number, radius: number) {
  return Math.abs(x) + radius <= FIELD_HALF_X && Math.abs(z) + radius <= FIELD_HALF_Z;
}

// Rasterize the same 0.1 m support samples previously obtained by vertical
// CAD raycasts. The fixed field is sampled once; A* never raycasts cold cells.
// Preserve the highest intersection of the actual source triangles, not an
// independently authored collision map.
const RESOLUTION=.1, HALF_X=Math.round(FIELD_HALF_X/RESOLUTION), HALF_Z=Math.round(FIELD_HALF_Z/RESOLUTION);
const WIDTH=2*HALF_X+1, DEPTH=2*HALF_Z+1;
function createSupportSamples(surfaces:readonly Surface[]){
  const samples=new Float64Array(WIDTH*DEPTH).fill(-Infinity);
  const v=new THREE.Vector3();
  for(const {mesh} of surfaces){
    const g=mesh.geometry,position=g.attributes.position,index=g.index;
    const points=new Float64Array(position.count*3);
    for(let i=0;i<position.count;i++){
      v.fromBufferAttribute(position,i).applyMatrix4(mesh.matrixWorld);
      points[3*i]=v.x;points[3*i+1]=v.y;points[3*i+2]=v.z;
    }
    const side=Array.isArray(mesh.material)?THREE.DoubleSide:mesh.material.side;
    const orientation=mesh.matrixWorld.determinant()<0?-1:1;
    const start=g.drawRange.start,end=Math.min(index?.count??position.count,start+g.drawRange.count);
    for(let i=start;i+2<end;i+=3){
      const a=3*(index?index.getX(i):i),b=3*(index?index.getX(i+1):i+1),c=3*(index?index.getX(i+2):i+2);
      const ax=points[a],ay=points[a+1],az=points[a+2],bx=points[b],by=points[b+1],bz=points[b+2],cx=points[c],cy=points[c+1],cz=points[c+2];
      const denominator=(bz-cz)*(ax-cx)+(cx-bx)*(az-cz);
      if(Math.abs(denominator)<1e-15||side===THREE.FrontSide&&denominator*orientation>0||side===THREE.BackSide&&denominator*orientation<0)continue;
      const minX=Math.max(-HALF_X,Math.ceil(Math.min(ax,bx,cx)/RESOLUTION-1e-9));
      const maxX=Math.min(HALF_X,Math.floor(Math.max(ax,bx,cx)/RESOLUTION+1e-9));
      const minZ=Math.max(-HALF_Z,Math.ceil(Math.min(az,bz,cz)/RESOLUTION-1e-9));
      const maxZ=Math.min(HALF_Z,Math.floor(Math.max(az,bz,cz)/RESOLUTION+1e-9));
      for(let ix=minX;ix<=maxX;ix++)for(let iz=minZ;iz<=maxZ;iz++){
        const x=ix*RESOLUTION,z=iz*RESOLUTION;
        const u=((bz-cz)*(x-cx)+(cx-bx)*(z-cz))/denominator;
        const w=((cz-az)*(x-cx)+(ax-cx)*(z-cz))/denominator;
        if(u< -1e-9||w< -1e-9||u+w>1+1e-9)continue;
        const y=u*ay+w*by+(1-u-w)*cy,key=(ix+HALF_X)*DEPTH+iz+HALF_Z;
        if(y<=10&&y>samples[key])samples[key]=y;
      }
    }
  }
  return samples;
}

// Locomotion remains a footprint-based training approximation of the CAD.
export function createArenaTerrain(root: THREE.Object3D) {
  root.updateMatrixWorld(true);
  const surfaces: Surface[] = [];
  root.traverse(object => {
    if (object instanceof THREE.Mesh) surfaces.push({ mesh: object, bounds: new THREE.Box3().setFromObject(object) });
  });
  const samples=createSupportSamples(surfaces);
  const raycaster = new THREE.Raycaster();
  const heightAt = (x: number, z: number) => {
    const ix=Math.round(x/RESOLUTION),iz=Math.round(z/RESOLUTION);
    return Math.abs(ix)<=HALF_X&&Math.abs(iz)<=HALF_Z?samples[(ix+HALF_X)*DEPTH+iz+HALF_Z]:-Infinity;
  };

  const cameraDistance = (from: THREE.Vector3, to: THREE.Vector3) => {
    const direction = to.clone().sub(from);
    const distance = direction.length();
    if (distance < .001) return distance;
    raycaster.set(from, direction.divideScalar(distance));
    let closest = distance;
    for (const { mesh, bounds } of surfaces) {
      if (!raycaster.ray.intersectsBox(bounds)) continue;
      const hit = raycaster.intersectObject(mesh, false)[0];
      if (hit && hit.distance < closest) closest = hit.distance;
    }
    return Math.max(.05, closest < distance ? closest - .12 : distance);
  };

  // Clip source CAD triangles to the same polygon and vertical interval as
  // zonesAtPosition. Never clamp an unrelated surface into a detection zone.
  const zoneSurface = (zone:{polygon:readonly (readonly [number,number])[];height:readonly [number,number]}) => {
    const polygon=zone.polygon.map(([x,z])=>new THREE.Vector2(x,z));
    const faces=THREE.ShapeUtils.triangulateShape(polygon,[]);
    const bounds=new THREE.Box3();
    for(const [x,z] of zone.polygon){bounds.expandByPoint(new THREE.Vector3(x,zone.height[0],z));bounds.expandByPoint(new THREE.Vector3(x,zone.height[1],z));}
    const fill:number[]=[],outline:number[]=[];
    const clip=(points:THREE.Vector3[],distance:(v:THREE.Vector3)=>number)=>{
      const result:THREE.Vector3[]=[];
      for(let i=0;i<points.length;i++){
        const a=points[i],b=points[(i+1)%points.length],da=distance(a),db=distance(b);
        if(da>=0)result.push(a);
        if((da>=0)!==(db>=0))result.push(a.clone().lerp(b,da/(da-db)));
      }
      return result;
    };
    const edgeDistance=(a:THREE.Vector2,b:THREE.Vector2,v:THREE.Vector3)=>(b.x-a.x)*(v.z-a.y)-(b.y-a.y)*(v.x-a.x);
    const vertices=[new THREE.Vector3(),new THREE.Vector3(),new THREE.Vector3()],normal=new THREE.Vector3(),delta=new THREE.Vector3(),triBox=new THREE.Box3();
    for(const surface of surfaces){
      if(!surface.bounds.intersectsBox(bounds))continue;
      const {mesh}=surface,g=mesh.geometry,pos=g.attributes.position,index=g.index;
      const start=g.drawRange.start,end=Math.min(index?.count??pos.count,start+g.drawRange.count);
      for(let i=start;i+2<end;i+=3){
        for(let j=0;j<3;j++)vertices[j].fromBufferAttribute(pos,index?index.getX(i+j):i+j).applyMatrix4(mesh.matrixWorld);
        const [a,b,c]=vertices;
        normal.subVectors(b,a).cross(delta.subVectors(c,a));
        const side=Array.isArray(mesh.material)?THREE.DoubleSide:mesh.material.side,orientation=mesh.matrixWorld.determinant()<0?-1:1;
        if(Math.abs(normal.y)<1e-10||side===THREE.FrontSide&&normal.y*orientation<0||side===THREE.BackSide&&normal.y*orientation>0||!triBox.setFromPoints(vertices).intersectsBox(bounds))continue;
        const vertical=clip(clip(vertices,v=>v.y-zone.height[0]),v=>zone.height[1]-v.y);
        if(vertical.length<3)continue;
        for(const face of faces){
          let points=vertical;
          const [u,v,w]=face.map(k=>polygon[k]);
          const sign=Math.sign((v.x-u.x)*(w.y-u.y)-(v.y-u.y)*(w.x-u.x));
          for(const [a,b] of [[u,v],[v,w],[w,u]])points=clip(points,p=>sign*edgeDistance(a,b,p));
          if(points.length<3)continue;
          for(let k=1;k+1<points.length;k++){
            const centroid=points[0].clone().add(points[k]).add(points[k+1]).multiplyScalar(1/3);
            // Reject vertical/degenerate and buried support faces.
            if(Math.abs(normal.subVectors(points[k],points[0]).cross(delta.subVectors(points[k+1],points[0])).y)<1e-10)continue;
            if(heightAt(centroid.x,centroid.z)>centroid.y+.12)continue;
            for(const v of [points[0],points[k],points[k+1]])fill.push(v.x,v.y,v.z);
          }
          for(let k=0;k<points.length;k++){
            const a=points[k],b=points[(k+1)%points.length];
            if(a.distanceToSquared(b)<1e-10)continue;
            if(polygon.some((u,j)=>{const v=polygon[(j+1)%polygon.length];return Math.abs(edgeDistance(u,v,a))<1e-7&&Math.abs(edgeDistance(u,v,b))<1e-7;})){
              if(heightAt((a.x+b.x)/2,(a.z+b.z)/2)>(a.y+b.y)/2+.12)continue;
              outline.push(a.x,a.y+.004,a.z,b.x,b.y+.004,b.z);
            }
          }
        }
      }
    }
    return {fill,outline};
  };
  return { heightAt, cameraDistance, zoneSurface };
}
export type ArenaTerrain = ReturnType<typeof createArenaTerrain>;

const SAMPLES = [
  [0, 0], [1, 0], [-1, 0], [0, 1], [0, -1],
  [.707, .707], [-.707, .707], [.707, -.707], [-.707, -.707],
];

export function supportedHeight(terrain: Pick<ArenaTerrain, "heightAt">, x: number, z: number, radius: number, previousY: number, step: number) {
  if (!insideField(x, z, radius)) return null;
  const center = terrain.heightAt(x, z);
  let low = center, high = center;
  for (let i = 1; i < SAMPLES.length; i++) {
    const [dx, dz] = SAMPLES[i];
    const height = terrain.heightAt(x + radius * dx, z + radius * dz);
    low = Math.min(low, height);
    high = Math.max(high, height);
  }
  // Three measured ~0.2m stair risers at the highpoint approach.
  // A rigid single-plane footprint cannot straddle two of these risers.
  // Only the stair strip permits articulated support; center motion still
  // obeys the existing step limit and the surrounding walls remain blocked.
  const stair=Math.abs(x)>=10.35&&Math.abs(x)<=12.05&&Math.abs(z-Math.sign(x)*4.65)<=.5;
  if (!Number.isFinite(low)) return null;
  if(stair&&step>=.20&&high-low<=.75&&Math.abs(center-previousY)<=step)return center;
  if (high - low > step || high - previousY > step || previousY - low > step) return null;
  return center;
}

export function moveOnArena(
  terrain: Pick<ArenaTerrain, "heightAt">, position: THREE.Vector3,
  dx: number, dz: number, radius: number, step: number, occupants: readonly Occupant[],
) {
  // Small substeps prevent crossing a narrow raised feature in one frame.
  const count = Math.max(1, Math.ceil(Math.hypot(dx, dz) / .08));
  const tryMove = (x: number, z: number) => {
    if (occupants.some(other => {
      const limit = radius + other.radius;
      const next = Math.hypot(x - other.position.x, z - other.position.z);
      // Permit separating from an existing overlap, never moving deeper into it.
      return next < limit && next < Math.hypot(position.x - other.position.x, position.z - other.position.z) - .0001;
    })) return false;
    const y = supportedHeight(terrain, x, z, radius, position.y, step);
    if (y === null) return false;
    position.set(x, y, z);
    return true;
  };
  for (let i = 0; i < count; i++) {
    const x = dx / count, z = dz / count;
    if (!tryMove(position.x + x, position.z + z)) {
      if (x) tryMove(position.x + x, position.z);
      if (z) tryMove(position.x, position.z + z);
    }
  }
  return position;
}

export function nearestDriveable<T extends Occupant & { driveable: boolean }>(player: THREE.Vector3, robots: readonly T[], reach = 1.65): T | null {
  let nearest: T | null = null, distance = reach;
  for (const robot of robots) {
    if (!robot.driveable) continue;
    const gap = Math.hypot(player.x - robot.position.x, player.z - robot.position.z);
    if (Math.abs(player.y - robot.position.y) < .65 && gap <= distance) {
      nearest = robot;
      distance = gap;
    }
  }
  return nearest;
}
