import { createRequire } from "node:module";
import { createServer } from "node:http";
import { readFileSync, createReadStream, existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { resolve } from "node:path";

// Use Vite's installed build dependency; no change to production packages.
const require = createRequire(import.meta.url);
const { build } = createRequire(require.resolve("vite"))("esbuild");
const root = fileURLToPath(new URL("../../../../public/", import.meta.url));
const result = await build({
  entryPoints: [fileURLToPath(new URL("./probe.js", import.meta.url))],
  bundle: true,
  write: false,
  define: { "import.meta.env.DEV": "false" },
  plugins: [
    {
      name: "instrument-arena",
      setup(builder) {
        builder.onLoad({ filter: /rmuc-3d-scene\.ts$/ }, ({ path }) => {
          let contents = readFileSync(path, "utf8");
          function replace(from, to) {
            if (contents.split(from).length !== 2)
              throw new Error("Update the benchmark hook for " + from);
            contents = contents.replace(from, to);
          }
          replace(
            "function simulate(tick:number){",
            `function simulate(tick:number){
        const t=performance.now();
        try {return fixed(tick)} finally {window.sim+=performance.now()-t;window.ticks++}
      }
      function fixed(tick:number){`,
          );
          replace(
            "try{renderer.render(scene, camera);}",
            `window.draw=requestFrame;
        window.before(renderer,scene,camera,frameStart);
        try{renderer.render(scene, camera);window.after(frameStart);}`,
          );
          return { loader: "ts", contents };
        });
      },
    },
  ],
});
createServer((req, res) => {
  const path = req.url;
  res.setHeader("Cache-Control", "no-store");
  if (/^\/[a-z0-9_-]+$/i.test(path)) {
    res.setHeader("Content-Type", "text/html");
    return res.end(
      '<!DOCTYPE html><meta name="viewport" content="width=device-width"><title>RMUC 2027</title><body style="margin:0"><div style="width:100vw;height:100vh"></div><script src="/bench.js"></script>',
    );
  }
  if (path === "/bench.js") {
    res.setHeader("Content-Type", "application/javascript");
    return res.end(result.outputFiles[0].contents);
  }
  if (/^\/(assets|rmuc-robots)\/[\w./-]+$/.test(path) && !path.includes("..")) {
    const file = resolve(root, "." + path);
    if (existsSync(file)) {
      res.setHeader("Content-Type", "application/octet-stream");
      return createReadStream(file).pipe(res);
    }
  }
  res.writeHead(404);
  res.end();
}).listen(46180, "127.0.0.1", () =>
  console.log("RMUC benchmark listening on 127.0.0.1:46180"),
);
