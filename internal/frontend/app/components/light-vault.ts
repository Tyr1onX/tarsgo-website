import {
  WebGLRenderer,
  PlaneGeometry,
  ShaderMaterial,
  Mesh,
  OrthographicCamera,
  Scene,
} from "three";

// Intersect each viewing ray with successive engraved discs. A single draw
// keeps the cost independent of the number of teeth and engraved strokes.
const fragmentShader = `
uniform float time,aspect,px;
uniform float elapsed;
varying vec2 coord;
float hash(float n){return fract(sin(n*13.421)*4123.64);}
float stroke(float d,float width){return 1.-smoothstep(0.,width,abs(d));}
void main(){
// One travelling pulse reaches the focus and radiates through the engravings.
float beat=elapsed*1.15;
float glow=pow(.5+.5*cos(beat),4.);
float burst=exp(-3.*pow(abs(time-7.),2.));
float end=smoothstep(9.,10.,time);
vec2 uv=(coord-.5)*vec2(aspect,1.);
float compact=1.-smoothstep(.76,1.05,aspect);
vec2 center=mix(vec2(.204*aspect,.032),vec2(0.,.178),compact);
center.x+=.036*sin(time*2.5);
center+=vec2(.012*sin(beat*.5),.008*cos(beat*.5));
vec2 q=uv-center;
float floorY=mix(-.34,-.06,compact);
float reflection=step(uv.y,floorY);
float grain=hash(floor(gl_FragCoord.y));
if(reflection>.5){
 q.y=2.*floorY-uv.y-center.y;
 q.x+=.105*(grain-.5)*(floorY-uv.y+.06);
 q.x+=.012*sin(uv.y*110.+beat*2.);
 q.y+=.016*(grain-.5);
}
float r=max(length(q),.0001), a=atan(q.y,q.x);
float phase=time*3.;
float zoom=mix(1.,.66,compact)*(1.+.42*burst+.08*sin(time*3.14));
vec3 gold=mix(vec3(1.,.64,.31),vec3(1.,.39,.095),burst);
vec3 ice=vec3(.33,.65,.84);
vec3 col=vec3(.012,.027,.05)+ice*.16*exp(-r*3.);
float ray=sin(a*14.+time)*.5+sin(a*31.-time)*.25+sin(a*71.)*.2;
col+=gold*(.16+.10*ray)*exp(-r*6.);
for(int i=0;i<LAYERS;i++){
 float z=float(i)+1.-fract(phase);
 float serial=float(i)+floor(phase);
 float angle=a+serial*.61+time*.14*cos(serial)+elapsed*(.046*cos(serial*3.14)+.012);
 float ring=zoom*(1.04+.21*sin(serial*.84))/(z+.28);
 // The summer school and open drawings bend the same vault into
 // oscillograms and polygonal sections, without borrowing archival images.
 float wave=exp(-5.*abs(time-4.));
 float drawing=exp(-5.*abs(time-6.));
 ring*=1.+wave*.17*sin(a*6.+serial+time*4.)+drawing*(.91/cos(mod(a,1.0472)-.5236)-1.);
 float d=r-ring;
 float tooth=angle*30.55775;
 float id=floor(tooth);
 float h=hash(mod(id,192.)+serial*201.);
 float arc=sin(angle*3.+serial+beat*.32);
 float alpha=smoothstep(0.,.94,z)*(1.-smoothstep(float(LAYERS)-2.,float(LAYERS),z))*(1.-end);
 vec3 metal=mix(ice,gold,smoothstep(-.3,.4,arc+burst));
 float echo=pow(.5+.5*cos(beat-ring*11.),8.);
 metal+=gold*echo*.62;
 float edge=stroke(d,px*1.8);
 float ticks=stroke(fract(tooth)-.5,.16)*step(0.,d)*step(d,ring*(.015+.068*h));
 float leaf=step(.12,fract(tooth))*step(d,0.)*step(-ring*(.04+h*.18),d);
 float sheen=pow(max(0.,cos(angle*2.+time)),8.);
 col*=1.-leaf*.52*alpha;
 col+=metal*alpha*(edge*(.38+.5*sheen)+ticks*.64+leaf*(.035+.24*sheen)*h
 +stroke(d+.03*ring,px)*step(0.,arc)*.46+.06*exp(-abs(d)*100.));
}
float path=q.y+.28*r+.08*sin(r*12.-time*2.+.24*sin(beat-r*5.))*smoothstep(0.,.3,r);
float gate=smoothstep(.0,.18,-q.x);
col+=gold*gate*(.24*exp(-abs(path)*22.)+1.2*stroke(path,px*2.)+.44*stroke(path+.022*r,px));
float pulse=pow(.5+.5*cos(beat+r*8.),20.);
col+=(gold+.45)*gate*pulse*(1.8*exp(-abs(path)*126.)+.32*exp(-abs(path)*24.));
float dust=hash(floor((a+3.15)*460.));
col+=gold*step(.925,dust)*pow(max(0.,cos(48.*r+64.*dust-time*6.-beat*1.6)),64.)*.6;
col+=(gold+.26)*(.011+.009*glow+.008*burst+.03*end)/(r+.003);
col+=gold*exp(-abs(q.y)*370.-abs(q.x)*7.)*.69;
col*=mix(1.,.13+grain*.36,reflection);
col*=smoothstep(0.,.42,coord.x+.05)*(.76+.24*cos(uv.y*5.));
col+=.024*(hash(dot(gl_FragCoord.xy,vec2(.71,12.1)))-.5);
gl_FragColor=vec4(col,1.);
}`;
export function createVault(canvas: HTMLCanvasElement, refresh: () => void) {
  const renderer = new WebGLRenderer({
    canvas,
    alpha: true,
    powerPreference: "low-power",
  });
  const scene = new Scene(),
    camera = new OrthographicCamera(-1, 1, 1, -1, 0, 2);
  camera.position.z = 1;
  const geometry = new PlaneGeometry(2, 2);
  const lite = navigator.hardwareConcurrency <= 4 || innerWidth < 760;
  const uniforms = {
    elapsed: { value: 0 },
    time: { value: 0 },
    aspect: { value: 1 },
    px: { value: 0.001 },
  };
  const material = new ShaderMaterial({
    uniforms,
    defines: { LAYERS: lite ? 6 : 10 },
    fragmentShader,
    vertexShader: `varying vec2 coord;void main(){coord=uv;gl_Position=vec4(position.xy,0.,1.);}`,
  });
  scene.add(new Mesh(geometry, material));
  canvas.addEventListener("webglcontextrestored", refresh);
  return {
    paint(t: number, elapsed: number, w: number, h: number) {
      const scale = Math.min(
        devicePixelRatio,
        1.5,
        Math.sqrt((lite ? 500000 : 1500000) / (w * h)),
      );
      if (
        canvas.width !== Math.floor(w * scale) ||
        canvas.height !== Math.floor(h * scale)
      )
        renderer.setSize(w * scale, h * scale, false);
      uniforms.elapsed.value = elapsed;
      uniforms.time.value = t;
      uniforms.aspect.value = w / h;
      uniforms.px.value = 1 / canvas.height;
      renderer.render(scene, camera);
    },
    dispose() {
      canvas.removeEventListener("webglcontextrestored", refresh);
      geometry.dispose();
      material.dispose();
      renderer.dispose();
    },
  };
}
export type Vault = ReturnType<typeof createVault>;
