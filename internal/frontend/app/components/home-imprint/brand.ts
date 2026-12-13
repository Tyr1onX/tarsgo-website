import { baseName } from "./identity.ts";
import * as T from "three";

// The lettering sits in the negative space above and below the official wordmark.
// One transparent plate in the scene lets the lake reflect the same light and type.
export function brandPlate(scene: T.Scene, signal: AbortSignal) {
  const sheet = document.createElement("canvas");
  sheet.width = 1700;
  sheet.height = 600;
  const ctx = sheet.getContext("2d")!;
  const ink = new T.CanvasTexture(sheet);
  const logo = new Image();
  logo.onload = () => {
    if (signal.aborted) return;
    ctx.drawImage(logo, 0, 0);
    ctx.fillStyle = "white";
    ctx.font = '600 88px "Songti SC", "SimSun", serif';
    ctx.letterSpacing = "8px";
    ctx.fillText(baseName, 493, 169);
    ctx.font = '500 53px "Helvetica Neue", sans-serif';
    ctx.letterSpacing = "14px";
    ctx.fillText("ROBOMASTER", 500, 502);
    ctx.letterSpacing = "10px";
    ctx.fillText("机器人研发", 1250, 502);
    ctx.fillRect(1085, 481, 116, 3);
    ink.needsUpdate = true;
  };
  logo.src = "/assets/images/Logo/tarsgo-logo-v5.svg";
  const metal = new T.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: { ink: { value: ink }, exit: { value: 0 }, light: { value: 0 } },
    vertexShader: `
      varying vec2 v;
      void main(){v=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader: `
      varying vec2 v;
      uniform sampler2D ink;
      uniform float exit, light;
      void main(){
        vec2 uv=(v-.5)*1.8+.5;
        float u=uv.x+.14*uv.y;
        float beam=exp(-pow(abs(u-.67-light)*8.,2.));
        float edge=texture2D(ink,uv+vec2(.0009,.003)).a-texture2D(ink,uv-vec2(.0009,.003)).a;
        vec3 gold=mix(vec3(.46,.22,.055),vec3(1.25,.98,.54),uv.y+beam*.6);
        if(uv.y>.65||uv.y<.34)gold=vec3(.97,.9,.73);
        float reveal=smoothstep(-.32,.0,u-1.5*exit);
        float shade=(1.-smoothstep(.23,.88,length((uv-.5)*vec2(1.,.86))))*.68*(1.-exit);
        float mask=texture2D(ink,uv).a*reveal;
        float alpha=mask+(1.-mask)*shade;
        gl_FragColor=vec4((gold+.32*edge+beam*.2)*mask/max(.001,alpha),alpha);
      }`,
  });
  const plate = new T.Mesh(new T.PlaneGeometry(1, 1), metal);
  scene.add(plate);
  signal.addEventListener("abort", () => ink.dispose(), { once: true });
  return (camera: T.PerspectiveCamera, exit: number, pointer: T.Vector2) => {
    plate.visible = exit < 1;
    if (!plate.visible) return;
    const portrait = camera.aspect < 1.16;
    const depth = portrait ? 2.1 : 5.6;
    const height = 2 * depth * Math.tan(T.MathUtils.degToRad(camera.fov / 2));
    const width = height * Math.min(portrait ? 0.79 * camera.aspect : 0.38 * camera.aspect, 0.82);
    plate.scale.set(width, (width * sheet.height) / sheet.width, 1).multiplyScalar(1.8);
    plate.position.set(
      portrait ? 0 : -0.255 * height * camera.aspect,
      (portrait ? -0.19 : -0.025) * height,
      -depth,
    );
    plate.position.applyQuaternion(camera.quaternion).add(camera.position);
    plate.quaternion.copy(camera.quaternion);
    metal.uniforms.exit.value = exit;
    metal.uniforms.light.value = pointer.x * 0.32 - exit * 0.52;
  };
}

export function loadSeal(onError: () => void) {
  return new T.TextureLoader().load("/assets/images/Home/imprint-seal-bdc275a5.png", undefined, undefined, onError);
}
