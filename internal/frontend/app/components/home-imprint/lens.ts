import * as T from "three";

const vert = `
varying vec2 v;
void main(){v=uv;gl_Position=vec4(position.xy,0.,1.);}`;
const blur = `
varying vec2 v;
uniform sampler2D source;
uniform vec2 stepSize;
void main(){
  vec2 a=stepSize,b=vec2(-a.x,a.y);
  vec3 c=texture2D(source,v).rgb*4.;
  c+=texture2D(source,v+a).rgb+texture2D(source,v-a).rgb;
  c+=texture2D(source,v+b).rgb+texture2D(source,v-b).rgb;
  gl_FragColor=vec4(min(c*.125,vec3(6.)),1.);
}`;
const finish = `
varying vec2 v;
uniform sampler2D source,depth,soft,wide,seal;
uniform vec2 pixel,fit;
uniform float time,nearZ,focus,aspect;
float ramp(float a,float b){return smoothstep(a,b,time);}
float hash(vec2 p){return fract(52.982*fract(dot(p,vec2(.06711056,.00583715))));}
vec3 film(vec3 x){
  x=max(x,vec3(0.));
  return pow(clamp(x*(2.51*x+.03)/(x*(2.43*x+.59)+.14),0.,1.),vec3(.45455));
}
void main(){
  vec2 p=(v-.5)*vec2(aspect,1.);
  float grain=hash(gl_FragCoord.xy)-.5;
  float z=texture2D(depth,v).r;
  float distance=nearZ*150./(150.-z*(150.-nearZ));
  float coc=min(1.,abs(1.-focus/distance)*.64)*(1.-ramp(12.,18.))*(.045+.955*ramp(7.,9.2));
  vec3 raw=texture2D(source,v).rgb;
  vec3 glow=texture2D(soft,v).rgb;
  vec3 halo=texture2D(wide,v).rgb;
  vec3 c=raw;
  if(coc>.065){
    vec2 d=pixel*coc*2.28;
    vec3 sum=vec3(0.);
    for(int i=0;i<8;i++){
      float a=float(i)*2.4+grain*.65;
      sum+=texture2D(source,v+d*sqrt((float(i)+.5)/8.)*vec2(cos(a),sin(a))).rgb;
    }
    c=mix(raw,sum*.125,smoothstep(.06,.42,coc));
  }
  c+=.052*glow+.096*halo;
  c*=1.-.51*smoothstep(.09,.55,dot(v-.5,v-.5));
  c=film(c*.91);
  c+=grain*.022;
  if(time>20.){
    // The arena turns into the die. The final neutral image is the original frame at 1.10 seconds.
    float close=ramp(20.42,23.32);
    float die=ramp(22.12,22.69);
    float lift=ramp(22.46,24.0);
    float paper=ramp(23.7,25.55);
    float radius=length(p);
    float angle=atan(p.y,p.x);
    float turn=angle+.065*log(radius+.01)+close*.71;
    float flutes=fract(turn*30.55775);
    float light=.5+.5*cos(3.*turn+close*3.);
    float edge=mix(length(vec2(aspect,1.))*.59,-.105,close);
    float reach=radius-edge+.054*sin(turn*3.)+.007*flutes;
    float band=exp(-abs(reach)*15.)*(1.-ramp(22.35,22.95));
    float relief=(.15+.85*light)*(.11+.69*flutes+.5*smoothstep(.9,.99,flutes));
    vec3 gold=vec3(1.,.745,.39);
    float wave=.5+.5*cos(6.283*radius*103.-close*3.);
    vec3 stamp=vec3(.035,.064,.059)+gold*(relief*band+pow(light,6.)*.21)*(.32+.8*band);
    stamp+=gold*wave*light*.088*(1.-paper);
    stamp+=gold*exp(-abs(reach)*172.)*.78*(1.-ramp(22.35,22.95));
    stamp+=grain*.021;
    c=mix(c,stamp,max(die,smoothstep(-.015,.024,reach)));
    c+=gold*exp(-radius*7.)*.26*die*(1.-lift);
    vec2 uv=(v-.5)*fit*mix(.95-.09*smoothstep(.65,1.3,aspect),1.,lift)+.5;
    vec3 logo=texture2D(seal,uv).rgb;
    float coverage=smoothstep(.008,.99,logo.r);
    vec2 g=vec2(.001,.00178);
    float bevel=texture2D(seal,uv+g).r-texture2D(seal,uv-g).r;
    float beam=exp(-pow(abs(uv.x-.18-.62*ramp(21.9,24.55)+.27*(uv.y-.5))*10.,2.));
    vec3 ink=gold*(.61+.34*uv.y+.53*beam+grain*.105)+.22*beam;
    float press=ramp(22.4,22.98);
    c=mix(c,ink,coverage*(.24*press+.76*lift))+.26*bevel*press;
    c=mix(c,logo,paper);
  }
  gl_FragColor=vec4(c,1.);
}`;

export function lens(renderer: T.WebGLRenderer, seal: T.Texture) {
  const hdr = { type: T.HalfFloatType };
  const frame = new T.WebGLRenderTarget(1, 1, { ...hdr, depthTexture: new T.DepthTexture(1, 1), samples: 2 });
  const small = new T.WebGLRenderTarget(1, 1, { ...hdr, depthBuffer: false });
  const wide = new T.WebGLRenderTarget(1, 1, { ...hdr, depthBuffer: false });

  const camera = new T.Camera();

  const shader = (fragmentShader: string, props: Record<string, unknown>) =>
    new T.ShaderMaterial({
      vertexShader: vert,
      fragmentShader,
      depthTest: false,
      depthWrite: false,
      uniforms: Object.fromEntries(Object.entries(props).map(([k, value]) => [k, { value }])),
    });
  const down = shader(blur, { source: null, stepSize: new T.Vector2() });
  const grade = shader(finish, {
    source: frame.texture,
    depth: frame.depthTexture,
    soft: small.texture,
    wide: wide.texture,
    seal,
    pixel: new T.Vector2(),
    fit: new T.Vector2(),
    aspect: 1,
    time: 0,
    focus: 1,
    nearZ: 0.02,
  });
  const quad = new T.Mesh(new T.PlaneGeometry(2, 2), down);
  quad.frustumCulled = false;
  function pass(mat: T.ShaderMaterial, target: T.WebGLRenderTarget | null) {
    quad.material = mat;
    renderer.setRenderTarget(target);
    renderer.render(quad, camera);
  }
  function shrink(src: T.WebGLRenderTarget, dest: T.WebGLRenderTarget) {
    down.uniforms.source.value = src.texture;
    down.uniforms.stepSize.value.set(0.78 / dest.width, 0.78 / dest.height);
    pass(down, dest);
  }
  return {
    frame,
    dispose() {
      for (const resource of [frame, small, wide, quad.geometry, down, grade]) resource.dispose();
    },
    resize(w: number, h: number, aspect: number, fit: T.Vector2) {
      frame.setSize(w, h);
      small.setSize(w >> 2, h >> 2);
      wide.setSize(w >> 4, h >> 4);
      grade.uniforms.pixel.value.set(1 / w, 1 / h);
      grade.uniforms.fit.value.copy(fit);
      grade.uniforms.aspect.value = aspect;
    },
    render(time: number, focus: number, near: number) {
      shrink(frame, small);
      shrink(small, wide);
      grade.uniforms.time.value = time;
      grade.uniforms.focus.value = focus;
      grade.uniforms.nearZ.value = near;
      pass(grade, null);
    },
  };
}
