import * as T from "three";
import { caldera, lakeSky, noise } from "../components/home-imprint/studio.ts";
import type { ArenaQuality } from "./rmuc-3d-settings";

export function createLake(quality: ArenaQuality, compact: boolean) {
  const lake = new T.Group();
  lake.name = "tianchi";
  lake.position.y = -0.78;
  const sky = lakeSky(lake);
  sky.scale.setScalar(2.1);
  sky.renderOrder = 4;
  sky.material.defines.ARENA_LAKE = 1;
  const bank = new T.Group();
  bank.scale.setScalar(2.35);
  lake.add(bank);
  const terrain = caldera(
    bank,
    quality === "low" || compact ? 320 : quality === "high" ? 768 : 512,
  );
  terrain.material.defines.ARENA_LAKE = 1;
  const water = new T.Mesh(
    new T.CircleGeometry(211, 96),
    new T.ShaderMaterial({
      defines: quality === "low" || compact ? { SIMPLE_WATER: 1 } : {},
      uniforms: { clock: { value: 0 } },
      vertexShader: `
      varying vec3 pos;
      void main(){
        pos=(modelMatrix*vec4(position,1.)).xyz;
        gl_Position=projectionMatrix*viewMatrix*vec4(pos,1.);
      }`,
      fragmentShader:
        noise +
        `
      uniform float clock;
      varying vec3 pos;
      void main(){
        vec2 p=pos.xz;
        vec3 eye=normalize(cameraPosition-pos);
        float chop=noise(vec2(p.x*1.8,p.y*6.-clock*.37));
        #ifdef SIMPLE_WATER
        float f=chop;
        #else
        float f=noise(vec2(p.x*5.+chop,p.y*28.+clock*.48));
        #endif
        float ripple=(.58*chop+.42*f-.5)*(1.-smoothstep(.12,1.,length(fwidth(p))));
        float fres=pow(1.-max(eye.y,0.),3.);
        vec2 sun=normalize(vec2(-.44,1.));
        float align=max(dot(eye.xz/max(.001,length(eye.xz)),sun),0.);
        float glint=pow(align,88.)*(1.-smoothstep(.1,.6,eye.y));
        // Analytic sky reflection, no scene capture or second CAD pass.
        vec3 c=mix(vec3(.006,.054,.061),vec3(.075,.145,.15),fres)*(.95+ripple*.47);
        c+=vec3(1.,.54,.19)*glint*(.14+pow(max(.51+ripple,0.),5.)*4.);
        vec2 q=abs(p)-vec2(24.9,12.9);
        float shore=length(max(q,0.));
        c*=.53+.47*smoothstep(0.,2.2,shore);
        c+=vec3(.12,.24,.22)*(1.-smoothstep(.02,.23,abs(shore-.22+.22*chop)))*f;
        gl_FragColor=vec4(c,1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
    }),
  );
  water.rotation.x = -Math.PI / 2;
  lake.add(water);
  lake.traverse((node) => {
    node.raycast = () => {};
  });
  return { lake, clock: water.material.uniforms.clock };
}
