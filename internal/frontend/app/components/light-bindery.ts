import * as T from "three";
const { sin, cos, PI } = Math;

// The crease lines radiate from a narrow pleated foot. Each segment has
// its own normal, so a moving softbox travels across the folds in sequence.
export function fan() {
  const geo = new T.BufferGeometry(),
    points: number[] = [],
    uv: number[] = [],
    indices: number[] = [];
  const ribs = 104,
    rows = 26;
  for (let j = 0; j <= ribs; j++) {
    const a = (j / ribs - 0.5) * 2.52;
    const r =
      1.83 -
      0.41 * Math.exp(-Math.abs(a) * 9) +
      0.052 * sin(22 * a) +
      0.025 * cos(a * 47);
    for (let k = 0; k <= rows; k++) {
      const u = k / rows,
        theta = a * (0.57 + 0.43 * u) - 0.18;
      const x = r * u * sin(theta) + 0.12 * sin(PI * u);
      const y = r * u * cos(theta);
      const z =
        0.012 +
        u * (0.22 + 0.11 * cos(5 * a + u * 3) + 0.058 * (j % 2)) +
        0.135 * sin(PI * u);
      points.push(x, y, z);
      uv.push(j / ribs, u);
      const b = j * (rows + 1) + k;
      if (j && k)
        indices.push(b - rows - 2, b - 1, b, b - rows - 2, b, b - rows - 1);
    }
  }
  geo.setAttribute("position", new T.Float32BufferAttribute(points, 3));
  geo.setAttribute("uv", new T.Float32BufferAttribute(uv, 2));
  geo.setIndex(indices);
  const flat = geo.toNonIndexed();
  geo.dispose();
  flat.computeVertexNormals();
  return flat;
}

// Tileable height fields: overlapping paper fibres, hammered hide and
// directional machining marks. Red carries height, green modulates gloss.
export function finish(kind: "vellum" | "hide" | "satin") {
  const n = 512,
    data = new Uint8Array(n * n * 4);
  let seed = 127;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const cells = Float32Array.from({ length: 64 * 64 }, random);
  const sample = (x: number, y: number) => cells[(x & 63) + 64 * (y & 63)];
  const field = (x: number, y: number) => {
    const a = Math.floor(x),
      b = Math.floor(y),
      s = x - a,
      t = y - b;
    return (
      (1 - t) * ((1 - s) * sample(a, b) + s * sample(a + 1, b)) +
      t * ((1 - s) * sample(a, b + 1) + s * sample(a + 1, b + 1))
    );
  };
  for (let y = 0; y < n; y++)
    for (let x = 0; x < n; x++) {
      const f = random(),
        d = field(x / 8, y / 8);
      const v =
        kind === "hide"
          ? 0.23 * f + 0.77 * Math.sqrt(d)
          : kind === "vellum"
            ? 0.5 * f +
              0.25 * field(x / 32, y / 2) +
              0.25 * field(x / 2, y / 16)
            : 0.22 * f + 0.78 * field(x / 128, y);
      const a = 4 * (x + y * n);
      data[a] = 255 * v;
      data[a + 1] = 135 + 119 * v;
      data[a + 2] = data[a + 3] = 255;
    }
  const tex = new T.DataTexture(data, n, n);
  tex.wrapS = tex.wrapT = T.RepeatWrapping;
  tex.generateMipmaps = true;
  tex.minFilter = T.LinearMipMapLinearFilter;
  tex.magFilter = T.LinearFilter;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}
