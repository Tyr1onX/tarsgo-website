import * as THREE from "three";

// One local RGBA lens atlas: translucent team rim, white-hot core and soft
// spill on the adjacent plate. No illumination is cast into the arena.
export function armorLensTexture(team:"red"|"blue"){
  const w=128,h=64,data=new Uint8Array(w*h*4),color=team==="red"?[255,42,65]:[50,117,255];
  const taper=(v:number,a:number,b:number)=>1-THREE.MathUtils.smoothstep(v,a,b);
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){
    const u=Math.abs((x+.5)/w*2-1),v=(y+.5)/h*2-1;
    const halo=taper(u,.76,1)*Math.exp(-((v/.52)**2))*.33;
    const lens=taper(u,.77,.85)*taper(Math.abs(v),.27,.35);
    const core=taper(u,.67,.77)*Math.exp(-((v/.10)**2));
    const reflection=taper(u,.70,.80)*Math.exp(-(((v-.20)/.055)**2))*.45;
    const highlight=Math.max(core,reflection),i=(y*w+x)*4;
    for(let c=0;c<3;c++)data[i+c]=Math.round(color[c]+(255-color[c])*highlight);
    data[i+3]=Math.round(255*Math.max(halo,lens*(.58+.42*highlight)));
  }
  const texture=new THREE.DataTexture(data,w,h);
  texture.colorSpace=THREE.SRGBColorSpace;texture.magFilter=THREE.LinearFilter;
  texture.generateMipmaps=true;texture.minFilter=THREE.LinearMipmapLinearFilter;texture.needsUpdate=true;
  return texture;
}

// The halo is a separate render-only plane placed just outside each real LED
// strip. It neither changes robot bounds nor enters projectile ray roots.
export function createArmorGlow(scene:THREE.Scene,robots:THREE.Object3D[]){
  const group=new THREE.Group();group.name="armor-glow";scene.add(group);
  const geometry=new THREE.PlaneGeometry(1,1);
  const materials={
    red:new THREE.MeshBasicMaterial({map:armorLensTexture("red"),transparent:true,depthWrite:false,toneMapped:false}),
    blue:new THREE.MeshBasicMaterial({map:armorLensTexture("blue"),transparent:true,depthWrite:false,toneMapped:false})
  };
  const slots:{robot:THREE.Object3D;source:THREE.Mesh;plane:THREE.Mesh;offset:THREE.Matrix4}[]=[];
  const z=new THREE.Vector3(0,0,1);
  for(const robot of robots){
    const team=robot.userData.team as "red"|"blue",center=robot.getWorldPosition(new THREE.Vector3());
    robot.traverse(source=>{
      if(!(source instanceof THREE.Mesh)||!source.userData.armorLed)return;
      source.geometry.computeBoundingBox();
      // The detector mesh batches four separate strips. Preserve their original
      // bounds from the existing batching step rather than drawing over its union.
      for(const box of (source.userData.armorLedBounds??[source.geometry.boundingBox!]) as THREE.Box3[]){
        const size=box.getSize(new THREE.Vector3()),point=box.getCenter(new THREE.Vector3());
        const thinX=size.x<size.z,normal=new THREE.Vector3(thinX?1:0,0,thinX?0:1);
        if(normal.clone().transformDirection(source.matrixWorld).dot(source.localToWorld(point.clone()).sub(center))<0)normal.negate();
        point.addScaledVector(normal,(thinX?size.x:size.z)/2+.003);
        const offset=new THREE.Matrix4().compose(point,new THREE.Quaternion().setFromUnitVectors(z,normal),new THREE.Vector3((thinX?size.z:size.x)*1.28,Math.max(.065,size.y*3.3),1));
        const plane=new THREE.Mesh(geometry,materials[team]);plane.matrixAutoUpdate=false;group.add(plane);
        slots.push({robot,source,plane,offset});
      }
    });
  }
  function update(){
    for(const {robot,source,plane,offset} of slots){
      plane.visible=robot.visible&&source.material instanceof THREE.MeshStandardMaterial&&source.material.emissiveIntensity>0;
      if(plane.visible){plane.matrix.multiplyMatrices(source.matrixWorld,offset);plane.matrixWorldNeedsUpdate=true;}
    }
  }
  function dispose(){group.removeFromParent();geometry.dispose();for(const material of Object.values(materials)){material.map!.dispose();material.dispose();}}
  return {group,update,dispose};
}


// Shared, render-only shell. The exact referee branch determines whether a
// contact can produce a ripple; the mesh never participates in ray roots.
export function createIonShieldMaterial(){
  return new THREE.ShaderMaterial({
    transparent:true,depthTest:true,depthWrite:false,side:THREE.FrontSide,
    uniforms:{strength:{value:0},time:{value:0},rippleAge:{value:2},rippleDirection:{value:new THREE.Vector3(0,1,0)},clipCount:{value:0},clipPlanes:{value:Array.from({length:5},()=>new THREE.Vector4())}},
    vertexShader:`
      varying vec3 vNormal; varying vec3 vView; varying vec3 vLocal; varying vec3 vWorld;
      void main(){
        vLocal=normalize(position);vWorld=(modelMatrix*vec4(position,1.)).xyz;
        vec4 p=modelViewMatrix*vec4(position,1.);
        vNormal=normalize(normalMatrix*normal);vView=normalize(-p.xyz);
        gl_Position=projectionMatrix*p;
      }`,
    fragmentShader:`
      uniform float strength,time,rippleAge;
      uniform vec3 rippleDirection;
      uniform int clipCount;uniform vec4 clipPlanes[5];
      varying vec3 vNormal,vView,vLocal,vWorld;
      float hexEdge(vec2 p){
        vec2 r=vec2(1.,1.7320508);
        vec2 a=mod(p,r)-r*.5;
        vec2 b=mod(p-r*.5,r)-r*.5;
        vec2 h=dot(a,a)<dot(b,b)?a:b;
        return max(abs(h.x),dot(abs(h),normalize(r)));
      }
      void main(){
        for(int i=0;i<5;i++){if(i<clipCount&&dot(clipPlanes[i],vec4(vWorld,1.))<0.)discard;}
        vec3 n=normalize(vLocal);
        float edge=pow(1.-max(0.,dot(normalize(vNormal),normalize(vView))),2.6);
        vec2 uv=vec2(atan(n.z,n.x)*3.82,asin(n.y)*3.82);
        float grid=smoothstep(.43,.49,hexEdge(uv));
        float wave=.5+.5*sin(n.y*11.-time*2.);
        float dist=acos(clamp(dot(n,rippleDirection),-1.,1.));
        float ripple=(1.-smoothstep(.0,.65,rippleAge))*exp(-pow((dist-rippleAge*4.)/.12,2.));
        float alpha=strength*(.012+edge*.52+grid*(.068+.10*edge)+wave*.008+ripple*.52);
        vec3 color=mix(vec3(.008,.18,.68),vec3(.12,.68,1.),clamp(edge*.85+ripple*.5,0.,1.));
        gl_FragColor=vec4(color,clamp(alpha,0.,.7));
        #include <colorspace_fragment>
      }`
  });
}

// The STEP colors are already converted by the GLB exporter. Only override
// confirmed arena finishes, never detector colors, team paint or lettering.
export function applyArenaSurfaceDetail(root:THREE.Object3D,anisotropy:number){
  const finishes={
    floor:{color:0x42494f,roughness:.93,metalness:0},
    ramp:{color:0x555d65,roughness:.95,metalness:0},
    panel:{color:0x989fa2,roughness:.88,metalness:0},
    alloy:{color:0xa5a9ac,roughness:.54,metalness:.62},
  };
  const variants=new Map<string,THREE.MeshStandardMaterial>();
  const originals=new Set<THREE.Material>();
  const position=new THREE.Vector3(),normal=new THREE.Vector3();
  let grain:THREE.DataTexture|undefined;
  root.traverse(mesh=>{
    if(!(mesh instanceof THREE.Mesh)||!(mesh.material instanceof THREE.MeshStandardMaterial))return;
    const source=mesh.material,name=source.name;
    let node:THREE.Object3D|null=mesh.parent;
    while(node&&node!==root&&!/^(floor_|(?:red|blue)-(?:road|ramp-dart-station|resource-zone)_|centre-platform_|base-footing_)/.test(node.name))node=node.parent;
    if(!node||node===root)return;
    const nodeName=node.name;
    let finish:keyof typeof finishes|undefined;
    if(name==="colour_0.2000,0.2000,0.2000"&&nodeName.startsWith("floor_"))finish="floor";
    if(name==="colour_0.2549,0.2549,0.2549"||name==="colour_0.7490,0.7490,0.7490"&&nodeName.startsWith("centre-platform_0_source_54261_"))finish="ramp";
    if(name==="colour_0.7843,0.7843,0.7059")finish="panel";
    if(name==="colour_default"&&nodeName.includes("road_"))finish="alloy";
    if(!finish)return;
    const key=source.uuid+finish;
    let material=variants.get(key);
    if(!material){
      const {color,roughness,metalness}=finishes[finish];
      material=source.clone();material.color.setHex(color);material.roughness=roughness;material.metalness=metalness;
      variants.set(key,material);originals.add(source);
    }
    if(finish==="floor"||finish==="ramp"){
      if(!grain){
        const size=128,data=new Uint8Array(size*size*4);
        for(let i=0;i<size*size;i++){
          const value=213+((Math.imul(i+1,0x19a13)>>>12)%43);
          data.set([value,value,value,255],i*4);
        }
        grain=new THREE.DataTexture(data,size,size);
        grain.wrapS=grain.wrapT=THREE.RepeatWrapping;grain.magFilter=THREE.LinearFilter;
        grain.generateMipmaps=true;grain.minFilter=THREE.LinearMipmapLinearFilter;
        grain.anisotropy=Math.min(4,anisotropy);grain.needsUpdate=true;
      }
      const geometry=mesh.geometry,p=geometry.getAttribute("position"),n=geometry.getAttribute("normal");
      if(!geometry.hasAttribute("uv")){
        const uv=new Float32Array(p.count*2);
        for(let i=0;i<p.count;i++){
          position.fromBufferAttribute(p,i);normal.fromBufferAttribute(n,i);
          const x=Math.abs(normal.x),y=Math.abs(normal.y),z=Math.abs(normal.z);
          uv[i*2]=(x>y&&x>z?position.z:position.x)*4;
          uv[i*2+1]=(z>=x&&z>=y||x>y&&x>z?position.y:position.z)*4;
        }
        geometry.setAttribute("uv",new THREE.BufferAttribute(uv,2));
      }
      // Linear roughness data leaves the sRGB paint and PVC albedo intact.
      material.roughnessMap=grain;
    }
    mesh.material=material;
  });
  root.traverse(object=>{
    if(object instanceof THREE.Mesh)for(const material of [object.material].flat())originals.delete(material);
  });
  for(const material of originals)material.dispose();
}

// Some source mechanism primitives contain interpolated normals opposite
// their triangle. Correct those fragments in view space on both sides,
// retaining the authored normal everywhere else and leaving ray faces alone.
export function orientArenaMechanismNormals(assemblies:readonly THREE.Object3D[]){
  for(const assembly of assemblies)assembly.traverse(object=>{
    if(!(object instanceof THREE.Mesh)||!(object.material instanceof THREE.MeshStandardMaterial))return;
    object.material.onBeforeCompile=shader=>{
      shader.fragmentShader=shader.fragmentShader.replace("#include <normal_fragment_begin>",`
        #include <normal_fragment_begin>
        vec3 triangleNormal = normalize(cross(dFdx(vViewPosition), dFdy(vViewPosition)));
        if(dot(normal, triangleNormal) < 0.0) {
          normal = -normal;
          nonPerturbedNormal = normal;
        }
      `);
    };
  });
}

export function createArenaContactShadows(scene:THREE.Scene,robots:readonly {object:THREE.Object3D;position:THREE.Vector3;radius:number}[],heightAt:(x:number,z:number)=>number){
  const geometry=new THREE.PlaneGeometry(2,2);
  geometry.rotateX(-Math.PI/2);
  const material=new THREE.ShaderMaterial({
    transparent:true,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-2,
    vertexShader:`
      varying vec2 texcoord;
      void main(){
        texcoord=uv;
        gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position,1.);
      }`,
    fragmentShader:`
      varying vec2 texcoord;
      void main(){
        float edge=1.-smoothstep(.12,1.,length(texcoord*2.-1.));
        gl_FragColor=vec4(.012,.017,.023,edge*edge*.52);
        #include <colorspace_fragment>
      }`,
  });
  const mesh=new THREE.InstancedMesh(geometry,material,robots.length);
  mesh.name="arena-contact-shadows";mesh.frustumCulled=false;mesh.raycast=()=>{};
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  scene.add(mesh);
  const pose=new THREE.Object3D(),up=new THREE.Vector3(0,1,0),normal=new THREE.Vector3();
  return {
    update(){
      let count=0;
      for(const {object,position,radius} of robots){
        if(!object.visible)continue;
        const {x,y,z}=position,span=.2;
        const dx=heightAt(x+span,z)-heightAt(x-span,z),dz=heightAt(x,z+span)-heightAt(x,z-span);
        normal.set(Number.isFinite(dx)&&Math.abs(dx)<.24?-dx:0,2*span,Number.isFinite(dz)&&Math.abs(dz)<.24?-dz:0).normalize();
        pose.quaternion.setFromUnitVectors(up,normal);
        pose.position.set(x,y+.012,z);pose.scale.set(radius*1.4,1,radius*1.4);
        pose.updateMatrix();mesh.setMatrixAt(count++,pose.matrix);
      }
      mesh.count=count;mesh.instanceMatrix.needsUpdate=true;
    },
    dispose(){mesh.removeFromParent();mesh.dispose();geometry.dispose();material.dispose();},
  };
}
