import * as T from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";

const tau = 2 * Math.PI,
  { sin, cos } = Math;
const mix = T.MathUtils.lerp;
const smooth = (a: number, b: number, t: number) => T.MathUtils.smoothstep(t, a, b);
const vec = () => new T.Vector3();

// Strip softboxes in linear HDR, with a warm edge and a cool overhead bounce.
export function lightbox(renderer: T.WebGLRenderer) {
  const w = 512,
    h = 256,
    data = new Uint16Array(w * h * 4);
  const panels = [
    [0.08, 0.61, 0.019, 0.18, 7, 5, 3],
    [0.255, 0.68, 0.115, 0.032, 4, 5, 5],
    [0.42, 0.56, 0.006, 0.15, 9, 11, 10],
    [0.45, 0.56, 0.003, 0.15, 7, 8, 7],
    [0.63, 0.64, 0.024, 0.2, 14, 10, 5],
    [0.82, 0.67, 0.13, 0.023, 5, 6, 6],
    [0.51, 0.91, 0.47, 0.028, 4, 4, 3],
    [0.8, 0.35, 0.09, 0.01, 2, 1.3, 0.7],
  ];
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const u = x / w,
        v = y / h,
        k = (y * w + x) * 4;
      const light = [0.026, 0.037, 0.034, 1];
      for (const [a, b, sx, sy, r, g, blue] of panels) {
        const p = Math.max(Math.abs(u - a) / sx, Math.abs(v - b) / sy);
        const f = 1 - smooth(0.84, 1.08, p);
        light[0] += f * r;
        light[1] += f * g;
        light[2] += f * blue;
      }
      for (let j = 0; j < 4; j++) data[k + j] = T.DataUtils.toHalfFloat(light[j]);
    }
  const tex = new T.DataTexture(data, w, h, T.RGBAFormat, T.HalfFloatType);
  tex.mapping = T.EquirectangularReflectionMapping;
  tex.needsUpdate = true;
  const generator = new T.PMREMGenerator(renderer);
  const result = generator.fromEquirectangular(tex);
  generator.dispose();
  tex.dispose();
  return result;
}
export const noise = `
float hash(vec2 p){
  vec3 v=fract(p.xyx*vec3(.1031,.1030,.0973));
  v+=dot(v,v.yzx+33.33);
  return fract((v.x+v.y)*v.z);
}
float noise(vec2 p){
  vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f);
  return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+1.),f.x),f.y);
}
float fbm(vec2 p){
  #ifdef ARENA_LAKE
  return .68*noise(p)+.32*noise(p*2.13);
  #else
  return .55*noise(p)+.27*noise(p*2.13)+.13*noise(p*4.34)+.05*noise(p*9.1);
  #endif
}`;
const world = `
varying vec3 pos;
varying float aspect;
void main(){
  aspect=projectionMatrix[1][1]/projectionMatrix[0][0];
  pos=(modelMatrix*vec4(position,1.)).xyz;
  gl_Position=projectionMatrix*viewMatrix*vec4(pos,1.);
}`;

// A folded caldera around the lake. Angle samples wrap so the orbit never crosses a seam.
export function caldera(scene: T.Scene | T.Group, N = 1792) {
  const realtime = N < 1792;
  const points: number[] = [],
    indices: number[] = [],
    zones: number[] = [],
    firs: number[] = [],
    needles: number[] = [];
  const fract = (x: number) => x - Math.floor(x);
  function ridges(a: number, n: number, seed: number) {
    const x = a * n,
      i = Math.floor(x);
    const random = (j: number) => fract(sin(((j % n) + seed) * 78.233) * 43758.5453);
    return mix(random(i), random(i + 1), fract(x));
  }
  // Short, uneven stands of conifers break the bank into near and far silhouettes.
  function fir(x: number, y: number, z: number, height: number, seed: number) {
    const lean = 0.065 * height * sin(seed);
    for (let tier = 0; tier < 4; tier++) {
      const base = y + (0.185 * tier - 0.072) * height,
        tip = y + (0.64 + 0.12 * tier) * height;
      const radius = (0.191 - 0.029 * tier) * height;
      for (let k = 0; k < 3; k++) {
        const angle = seed + (k * Math.PI) / 3;
        const dx = cos(angle) * radius,
          dz = sin(angle) * radius;
        firs.push(x - dx, base, z - dz, x + dx, base + 0.02 * height, z + dz, x + lean, tip, z);
        const tint = 0.004 + 0.004 * sin(seed * 23) + 0.003 * tier;
        needles.push(0.002, 0.006, 0.006, 0.003, 0.009, 0.007, tint * 0.81, tint * 1.5, tint * 1.18);
      }
    }
  }
  function strip(layer: number, steps: number) {
    const first = zones.length;
    // The simulator can look back over the ridgeline from above.
    const rows = steps + (realtime ? 1 : 0);
    for (let i = 0; i < N; i++) {
      const s = i / N,
        a = tau * s,
        x = sin(a),
        z = -cos(a);
      const n = (f: number) => ridges(s, f, layer * 41 + 11);
      const cut = Math.exp(-((x - 0.39) ** 2 + (z + 0.922) ** 2) * 48);
      const crown =
        0.44 + 0.28 * n(13) + 0.24 * n(32) + 0.18 * n(79) + 0.107 * n(210) + 0.063 * n(447) + 0.034 * n(927);
      const h = (crown - 0.35 * cut) * (0.9 + 0.15 * cos(8 * a - 0.83) + 0.11 * sin(17 * a));
      const shore = 0.8 + 1.4 * n(14) + 0.64 * n(27) + 0.3 * n(140);
      for (let j = 0; j <= rows; j++) {
        const u = Math.min(j / steps, 1);
        const flute = n(108) * 0.36 + n(238) * 0.2 + n(49) * 0.44;
        const gully = Math.abs(sin(a * 43 + 2.1 * n(65) + u * 2.3 + sin(14 * a) * 2 + 0.52 * n(401)));
        let r, y;
        if (layer === 0) {
          r = 77 + 6 * u;
          y = -0.56 + u * 12.8 * (crown * 0.85 - 0.36 * cut);
        } else if (layer === 1) {
          const rise = u * (0.66 + 0.34 * u);
          r = 32 + shore * 2 + 15 * u + flute * 4 - 2.7 * gully + 1.2 * sin(19 * a + u * 3);
          y =
            -0.21 +
            rise * (8.87 * h - 2.4 * cut) +
            sin(u * Math.PI) * ((flute - 0.5) * 3 - 1.8 * gully) +
            0.14 * (ridges(s, 371, j + 43) - 0.5) +
            0.28 * u * (n(661) - 0.5);
        } else {
          // Rocky headlands leave both the lake centre and the later arena clear.
          const near = layer === 3;
          const ridge = near
            ? 0.02 + 1.23 * Math.pow(0.5 + 0.5 * cos(5 * a + 2.86), 3)
            : 0.67 + 0.47 * cos(7 * a - 1.7);
          r = (near ? 13 : 25) + shore * (near ? 2.1 : 3.4) + u * (near ? 6 : 9) + 0.58 * flute;
          if (near) r += 8 * Math.max(0, x);
          y =
            -0.12 +
            u * (near ? 1.63 : 3.85) * ridge * crown * (0.64 + 0.58 * flute) * (1 - 0.73 * cut) -
            0.23 * gully * sin(Math.PI * u);
        }
        if (j > steps) {
          r += layer === 1 ? 14 : 4;
          y = -0.45;
        }
        points.push(x * r, y, z * r);
        zones.push(layer);
        if (layer === 3 && y > 0.04 && n(43) > 0.34 && j >= 3) {
          const seed = fract(sin(i * 73.61 + j * 43.79) * 4529.32);
          if (seed < (realtime ? 0.45 : 0.76)) {
            const offset = 0.29 * sin(83 * seed);
            fir(x * (r + offset), y - 0.05, z * (r + offset), 0.17 + 0.33 * seed * (0.36 + n(26)), seed * 47);
          }
        }
        if (j < rows) {
          const l = first + i * (rows + 1) + j,
            k = first + ((i + 1) % N) * (rows + 1) + j;
          indices.push(l, k, l + 1, l + 1, k, k + 1);
        }
      }
    }
  }
  strip(0, 1);
  strip(1, realtime ? 15 : 33);
  strip(2, realtime ? 6 : 12);
  strip(3, realtime ? 4 : 6);
  const woods = new T.BufferGeometry();
  woods.setAttribute("position", new T.Float32BufferAttribute(firs, 3));
  woods.setAttribute("color", new T.Float32BufferAttribute(needles, 3));
  scene.add(new T.Mesh(woods, new T.MeshBasicMaterial({ side: T.DoubleSide, vertexColors: true })));
  const geo = new T.BufferGeometry();
  geo.setAttribute("position", new T.Float32BufferAttribute(points, 3));
  geo.setAttribute("zone", new T.Float32BufferAttribute(zones, 1));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  const terrain = new T.Mesh(
    geo,
    new T.ShaderMaterial({
      side: T.DoubleSide,
      vertexShader: `
      attribute float zone;
      varying float layer;
      varying vec3 pos,n,worldPos;
      void main(){
        pos=position;n=normal;layer=zone;
        worldPos=(modelMatrix*vec4(pos,1.)).xyz;
        gl_Position=projectionMatrix*viewMatrix*vec4(worldPos,1.);
      }`,
      fragmentShader:
        noise +
        `
    varying float layer;
    varying vec3 pos,n,worldPos;
    void main(){
      if(pos.y<0.)discard;
      vec3 norm=normalize(n);
      vec3 view=normalize(worldPos-cameraPosition);
      vec3 sun=normalize(vec3(.43,.14,-1.));
      float glow=exp(-length(view-sun)*4.);
      float height=pos.y;
      vec2 p=pos.xz;
      float back=1.-step(.5,layer),rim=1.-step(1.5,layer);
      vec2 face=vec2(dot(p,vec2(1.,-.57))+.41*height,height+.08*p.x);
      float stone=fbm(face*vec2(3.8,1.35));
      float fine=noise(face*vec2(38.,24.));
      float slope=clamp(norm.y,0.,1.);
      float strata=.5+.5*sin(17.*(height+.11*p.x+.49*stone));
      float fracture=fbm(face*vec2(12.,3.)+.83*stone);
      float sunlit=smoothstep(-.03,.87,dot(norm,normalize(vec3(.84,.41,.34)))+.42*(stone-.5));
      float driftSnow=fbm(p*vec2(1.7,.69)+.23*stone);
      float frost=smoothstep(5.32,7.4,height+1.4*slope+3.86*(stone-.51)+2.2*(fracture-.5)+1.14*(fine-.5)+3.4*(driftSnow-.5))*rim;
      frost*=smoothstep(.19,.5,slope+.25*(stone-.5));
      vec3 basalt=mix(vec3(.006,.013,.013),vec3(.072,.063,.042),sunlit);
      basalt*=.18+.79*stone+.18*strata+.24*fine+.54*fracture;
      vec3 snow=mix(vec3(.108,.174,.173),vec3(.755,.601,.389),sunlit)*(.71+.52*stone);
      vec3 forest=vec3(.0028,.009,.008)+vec3(.011,.015,.009)*sunlit*(.32+.62*stone+.25*fine);
      vec3 rock=mix(forest,mix(basalt,snow,frost),rim);
      float mist=exp(-height*.5);
      vec3 air=vec3(.087,.128,.119)+vec3(.35,.196,.072)*glow;
      float haze=mix(.04,.17,rim)+mist*(.15+.18*rim)+.43*back;
      float cloud=fbm(vec2(.17*p.x+.13*p.y,1.7*height));
      haze+=exp(-abs(height-1.95-.65*sin(.34*p.x))*1.9)*.38*cloud*rim;
      haze*=1.-.67*step(2.5,layer);
      vec3 color=mix(rock,air,haze)+vec3(.51,.28,.105)*glow*glow*(.12+.43*rim);
      #ifndef ARENA_LAKE
      float contour=height*(layer>2.5?6.:3.6);
      float width=max(.0001,fwidth(contour));
      float line=1.-smoothstep(.012,.02+width,abs(fract(contour+.5)-.5));
      float carved=line*(1.-smoothstep(.17,.58,width))*(1.-rim);
      color+=vec3(.088,.053,.02)*carved*(.36+.64*stone);
      #endif
      color+=vec3(.077,.054,.024)*exp(-height*26.);
      gl_FragColor=vec4(color,1.);
      #ifdef ARENA_LAKE
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
      #endif
    }`,
    }),
  );
  scene.add(terrain);
  return terrain;
}

export function lakeSky(scene: T.Scene | T.Group) {
  const sky = new T.Mesh(
    new T.SphereGeometry(105, 48, 24),
    new T.ShaderMaterial({
      side: T.BackSide,
      depthWrite: false,
      vertexShader: world,
      fragmentShader:
        noise +
        `
    varying vec3 pos;varying float aspect;
    void main(){
      vec3 d=normalize(pos-cameraPosition);
      float portrait=1.-smoothstep(.5,1.1,aspect);
      float y=max(0.,d.y);
      vec3 sun=normalize(vec3(.44-.36*portrait,.095+.039*portrait,-1.));
      float r=length(d-sun);
      float cloud=fbm(vec2(4.*d.x+1.8*d.z+2.*y,34.*y+2.4*d.z));
      float silk=fbm(vec2(11.*d.x+4.*d.z,128.*y+d.x));
      float veil=exp(-y*6.2)*(.66+.46*cloud+.16*silk);
      vec3 gold=vec3(1.,.65,.295);
      vec3 c=vec3(.004,.011,.013)+vec3(.102,.174,.166)*veil;
      c+=gold*(.43*exp(-r*4.9)+.72*exp(-r*14.))*(.65+.63*cloud+.15*silk);
      c+=vec3(2.6,1.88,.86)*(1.-smoothstep(.054,.055,r))*(.65+.63*cloud);
      gl_FragColor=vec4(c,1.);
      #ifdef ARENA_LAKE
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
      #endif
    }`,
    }),
  );
  sky.renderOrder = -100;
  scene.add(sky);
  return sky;
}

export function landscape(scene: T.Scene, mirror: T.WebGLRenderTarget) {
  caldera(scene);
  lakeSky(scene);
  const uniforms = {
    reflection: { value: mirror.texture },
    vp: { value: new T.Matrix4() },
    unfold: { value: 0 },
    clock: { value: 0 },
  };
  const floor = new T.Mesh(
    new T.PlaneGeometry(180, 180),
    new T.ShaderMaterial({
      uniforms,
      vertexShader: world,
      fragmentShader:
        noise +
        `
    uniform sampler2D reflection;
    uniform mat4 vp;
    uniform float unfold,clock;
    varying vec3 pos;
    void main(){
      vec2 p=pos.xz;
      float d=length(p),v=length(cameraPosition-pos);
      vec4 screen=vp*vec4(pos,1.);
      vec2 uv=.5+.5*screen.xy/screen.w;
      vec2 eye=normalize(cameraPosition.xz-p);
      float glancing=clamp(1.-cameraPosition.y/v,0.,1.);
      float fres=pow(glancing,3.);
      float wet=smoothstep(.52,1.7,d);
      float farWater=smoothstep(2.,14.,v);
      float chop=noise(vec2(p.x*2.6,p.y*12.-clock*.37));
      float f=noise(vec2(p.x*9.+chop,p.y*62.+clock*.48));
      float ripple=mix(.58*chop+.42*f-.5,.93*(noise(p*vec2(.84,2.7)+clock*.086)-.5),farWater);
      ripple*=1.-smoothstep(.08,.46,fwidth(v));
      float glint=pow(max(dot(eye,normalize(vec2(-.44,1.))),0.),190.);
      uv+=vec2(.12,1.)*ripple*mix(.003,.021+glint*.013,wet);
      vec3 ref=texture2D(reflection,uv).rgb;
      ref/=1.+ref*.91;
      vec3 c=mix(vec3(.003,.009,.011),vec3(.008,.024,.023),wet*(1.-unfold));
      c+=ref*(.165+.51*fres)*(.95+ripple*.26)*(1.-unfold);
      c+=vec3(.65,.315,.075)*glint*wet*pow(max(.48+ripple,0.),5.)*(1.-unfold);
      float a=atan(p.x,p.y);
      float q=d+.02*sin(a*3.+d*2.-clock*.25)+.013*sin(7.*a+d);
      float edge=max(.00001,fwidth(q));
      float lines=1.-smoothstep(.00055,.00055+edge,abs(fract(q*40.)-.5)/40.);
      c+=vec3(.145,.087,.032)*lines*smoothstep(.42,.54,d)*(1.-smoothstep(.69,.94,d))*(1.-unfold);
      c+=vec3(.007,.012,.011)*smoothstep(1.,9.,v);
      gl_FragColor=vec4(c,1.);
    }`,
    }),
  );
  floor.rotation.x = -Math.PI / 2;
  floor.position.y = -0.001;
  scene.add(floor);
  return { floor, uniforms };
}

// Sample one radius per leaf from the same CAD that will stand in the centre.
// A short circular filter keeps small holes in the mesh from notching the rim.
const count = 192;
export function footprintOf(model: T.Group) {
  const samples = new Float32Array(count);
  model.traverse((part) => {
    if (!(part instanceof T.Mesh)) return;
    const p = part.geometry.attributes.position;
    for (let i = 0; i < p.count; i++) {
      if (p.getY(i) > 0.234) continue;
      const x = p.getX(i),
        z = p.getZ(i);
      const bin = (Math.round((Math.atan2(x, z) * count) / tau) + count) % count;
      samples[bin] = Math.max(samples[bin], Math.hypot(x, z));
    }
  });
  const profile = samples.map((_, i) => {
    let sum = 0;
    for (let k = -5; k <= 5; k++) sum += (6 - Math.abs(k)) * samples[(i + k + count) % count];
    return sum / 36;
  });
  const low = Math.min(...profile),
    span = Math.max(...profile) - low;
  return profile.map((r) => (r - low) / span);
}

// Each leaf keeps its own longitudinal axis as the twisted band closes into a drum.
export function leaves(scene: T.Scene, centerX: number, centerZ: number, imprint: Record<string, T.IUniform>) {
  const geo = new RoundedBoxGeometry(0.018, 0.66, 0.086, 2, 0.0032);
  const mat = new T.MeshStandardMaterial({
    metalness: 0.91,
    roughness: 0.235,
    clippingPlanes: [new T.Plane(vec().set(0, 1, 0), 0.001)],
  });
  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, imprint);
    const common = "varying vec3 local; varying float leaf; varying vec4 castUV;\n";
    shader.vertexShader =
      common +
      "uniform mat4 dieView;\n" +
      shader.vertexShader.replace(
        "#include <begin_vertex>",
        `
      #include <begin_vertex>
      local=position;leaf=float(gl_InstanceID);
      castUV=dieView*modelMatrix*instanceMatrix*vec4(position,1.);
    `,
      );
    shader.fragmentShader =
      common +
      "uniform float press;uniform sampler2D dieMap;\n" +
      shader.fragmentShader
        .replace(
          "#include <color_fragment>",
          `
      float band=smoothstep(.307,.309,abs(local.y));
      float trim=smoothstep(.0396,.0425,abs(local.z))*smoothstep(.006,.0087,abs(local.x));
      float cut=1.-smoothstep(.0006,.0015,abs(abs(local.y)-.267));
      float rim=max(max(band,trim),cut);
      float warm=smoothstep(-.012,.25,sin(leaf*.09817477+.8));
      float brush=sin(local.y*2400.+leaf)*.046;
      vec3 brass=vec3(.81,.476,.18);
      diffuseColor.rgb=mix(mix(vec3(.046,.091,.083),brass,warm),vec3(.97,.62,.235),rim);
      diffuseColor.rgb*=.94+brush+.055*cos(leaf*3.);
      vec3 gilt=vec3(0.),dieNormal=vec3(0.);
      float recess=0.;
      if(press>0.){
        vec2 p=.5+.5*castUV.xy/castUV.w;
        vec2 e=1.25/vec2(textureSize(dieMap,0));
        vec4 coat=texture2D(dieMap,p);
        vec4 dx=texture2D(dieMap,p+vec2(e.x,0))-texture2D(dieMap,p-vec2(e.x,0));
        vec4 dy=texture2D(dieMap,p+vec2(0,e.y))-texture2D(dieMap,p-vec2(0,e.y));
        float edge=clamp(length(dx)+length(dy),0.,1.);
        float shade=smoothstep(-.67,.94,dot(coat.xyz*2.-1.,vec3(-.53,.76,.34)));
        recess=press*coat.a;
        dieNormal=coat.rgb*2.-1.;
        float facet=smoothstep(.03,.28,abs(dieNormal.y));
        float etch=step(.8,fract((local.y+.002*dieNormal.x)*59.));
        diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.031,.066,.062)+.049*rim,press*.89);
        diffuseColor.rgb=mix(diffuseColor.rgb,mix(vec3(.034,.048,.037),brass,shade*.84),recess);
        gilt=vec3(.97,.563,.203)*press*(edge*.33+coat.a*(.008+.104*shade*shade+.078*etch*facet));
      }
    `,
        )
        .replace(
          "#include <normal_fragment_maps>",
          `
      #include <normal_fragment_maps>
      normal=normalize(normal+recess*vec3(dieNormal.xy*.75,.38*dieNormal.z));
      roughnessFactor=mix(roughnessFactor,.38,recess);
    `,
        )
        .replace(
          "#include <emissivemap_fragment>",
          `
      totalEmissiveRadiance+=gilt;
      totalEmissiveRadiance+=vec3(.115,.05,.013)*rim*(.34+.66*warm);
    `,
        );
  };
  const mesh = new T.InstancedMesh(geo, mat, count);
  mesh.frustumCulled = false;
  scene.add(mesh);
  const radial = vec(),
    up = vec().set(0, 1, 0),
    axis = vec(),
    normal = vec(),
    tangent = vec(),
    point = vec(),
    basis = new T.Matrix4(),
    scale = vec();
  return (time: number, clock: number, pointer: T.Vector2, profile?: Float32Array) => {
    const reprise = time > 13.1;
    mesh.visible = time < 8.55 || reprise;
    if (!mesh.visible) return;
    const align = smooth(0.5, 5.4, time),
      out = smooth(5.25, 8.55, time);
    const drift = 0.97 * sin(clock * 0.18);
    const spin = 0.52 * time + drift * (1 - align) + 0.16 * pointer.x;
    const tilt = (0.55 + pointer.y * 0.13) * (1 - align);
    const register = smooth(0.74, 3.28, time) * (1 - smooth(4.38, 6.2, time));
    for (let i = 0; i < count; i++) {
      const u = (tau * i) / count,
        a = u + spin,
        h = sin(2 * u + 0.64 + drift);
      const phase = (1 - align) * (1.52 * sin(2 * u + 0.45 + drift) + 0.48 * sin(3 * u + drift) + 0.26);
      const drop = smooth(5.15 + 0.47 * (1 + cos(a - 0.6)), 7.6 + 0.84 * (0.5 + 0.5 * cos(a - 0.6)), time);
      const k = (((a + 0.15 + tau) * count) / tau) % count,
        lo = Math.floor(k);
      const corner = profile ? mix(profile[lo], profile[(lo + 1) % count], k - lo) : 0.5;
      const radius = register * 0.082 * corner + mix(0.75 + 0.12 * cos(3 * u + drift), 0.522, align) + 0.54 * drop;
      radial.set(sin(a), 0, cos(a));
      tangent.set(cos(a), 0, -sin(a));
      // Reopen the same set of leaves at arena scale, now hinged along its perimeter.
      if (reprise) {
        const wind = sin(3 * u + time * 1.38),
          rise = smooth(13.8 + 0.5 * wind, 17.7 + 0.6 * wind, time);
        const close = smooth(20.45, 23.1, time);
        const angle = u + 0.15 * (time - 16) + 0.38 * close;
        radial.set(sin(angle), 0, cos(angle));
        tangent.set(cos(angle), 0, -sin(angle));
        const pitch = 0.15 + 0.195 * wind + 0.19 * (1 - close);
        axis.copy(radial).multiplyScalar(cos(pitch)).addScaledVector(up, sin(pitch));
        point.copy(radial).multiplyScalar(18.5 + 0.64 * wind - 5 * close);
        point.y = -9 + rise * (8.96 + 0.4 * wind) + close * 6.4;
        point.addScaledVector(axis, 6.4);
        point.x += centerX;
        point.z += centerZ;
        normal.crossVectors(tangent, axis);
        scale.set(29 - 9 * close, 19.4, 3.8);
        basis.makeBasis(tangent, axis, normal).scale(scale).setPosition(point);
        mesh.setMatrixAt(i, basis);
        continue;
      }
      axis.copy(up).multiplyScalar(cos(phase)).addScaledVector(radial, sin(phase));
      point.copy(radial).multiplyScalar(radius);
      point.y = mix(0.92 + 0.24 * h + 0.08 * cos(3 * u), 0.426, align) - 0.99 * drop;
      point.y += register * (corner - 0.5) * 0.136 - tilt * point.x * 0.54;
      axis.applyAxisAngle(tangent, -1.24 * drop);
      normal.crossVectors(tangent, axis);
      scale.set(mix(1.03, 0.91, align), mix(0.92 + 0.21 * cos(3 * u - 0.5), 1.35, align), 1 - 0.54 * out);
      basis.makeBasis(tangent, axis, normal).scale(scale).setPosition(point);
      mesh.setMatrixAt(i, basis);
    }
    mesh.instanceMatrix.needsUpdate = true;
  };
}
