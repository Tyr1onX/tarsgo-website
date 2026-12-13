import * as T from "three";
// Long softboxes reflected in the metal. Local coordinates pin the cutting marks to each moving part.
export function metal(color: number, roughness = 0.33) {
  const m = new T.MeshStandardMaterial({
    color,
    metalness: 0.76,
    roughness,
    side: T.DoubleSide,
  });
  m.onBeforeCompile = (s) => {
    s.vertexShader =
      "varying vec3 stock;\n" +
      s.vertexShader.replace(
        "#include <begin_vertex>",
        "#include <begin_vertex>\n stock=position;",
      );
    s.fragmentShader =
      "varying vec3 stock;\n" +
      s.fragmentShader
        .replace(
          "#include <roughnessmap_fragment>",
          `
 #include <roughnessmap_fragment>
 float line=stock.y*430.+stock.z*117.+sin(stock.x*9.)*.35;
 float cut=sin(line)*sin(line*1.73)*.12/(1.+fwidth(line));
 float grit=fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711,.00584))))-.5;
 roughnessFactor+=cut+grit*.045;
 `,
        )
        .replace(
          "#include <opaque_fragment>",
          `
 vec3 r=inverseTransformDirection(reflect(-normalize(vViewPosition),normal),viewMatrix);
 float w=roughnessFactor;
 float strip=abs(r.x+.37*r.y+.36);
 float sky=exp(-strip*strip/(w*w*.33))*(.28+.72*smoothstep(-.6,.65,r.y));
 float edge=pow(max(0.,dot(r,normalize(vec3(.85,.42,-.32)))),10./w);
 vec3 studio=vec3(.15,.21,.24)+sky*vec3(2.3,2.1,1.75)+edge*vec3(3.,3.5,4.)+vec3(.7,.42,.2)*smoothstep(.76,.98,-r.y);
 outgoingLight+=studio*mix(diffuseColor.rgb,vec3(.8,.91,1.),.38*pow(1.-abs(dot(normal,normalize(vViewPosition))),4.))*(1.+cut+grit*.085);
 #include <opaque_fragment>`,
        );
  };
  return m;
}
