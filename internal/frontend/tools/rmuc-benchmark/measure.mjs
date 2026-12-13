// Input for ego-browser nodejs. The shell supplies p, directory, tag, mobile and soak.
const fs = await import("node:fs");
const out = (await import("node:path")).join(
  directory,
  (soak ? "soak-" : "") + tag + (mobile ? "mobile" : ""),
);
await p.cdp("Emulation.setDeviceMetricsOverride", {
  width: mobile ? 844 : 1280,
  height: mobile ? 390 : 720,
  deviceScaleFactor: mobile ? 2 : 1,
  mobile,
});
await p.cdp("Emulation.setTouchEmulationEnabled", { enabled: mobile });
await p.goto("http://127.0.0.1:46180/" + tag);
await p.waitForFunction(() => window.loaded > 0);
if (
  !(await p.evaluate(
    () => Number(rr.domElement.dataset.cadInfantryInstances) === 4,
  ))
)
  throw new Error("Missing robot CAD assets");
console.log(
  await p.evaluate(() => {
    let gl = rr.getContext();
    return [
      loaded,
      innerWidth,
      innerHeight,
      devicePixelRatio,
      gl.getParameter(
        gl.getExtension("WEBGL_debug_renderer_info").UNMASKED_RENDERER_WEBGL,
      ),
      document.hidden,
    ];
  }),
);
if (fs.existsSync(out + ".jsonl"))
  throw new Error("Choose a new output directory or tag");
async function sample(name, ms, force = false) {
  let stats = await p.evaluate(
    async ([ms, force]) => {
      rows.length = 0;
      let start = performance.now();
      if (force) {
        while (performance.now() - start < ms) {
          draw();
          await new Promise(requestAnimationFrame);
        }
      } else await new Promise((r) => setTimeout(r, ms));
      let data = rows.slice(1),
        avg = (a) => a.reduce((s, x) => s + x, 0) / a.length,
        values = (k) =>
          data
            .map((x) => x[k])
            .filter(Number.isFinite)
            .sort((a, b) => a - b),
        a = values("ms"),
        pct = (q) => a[Math.floor(a.length * q)];
      return {
        n: a.length,
        fps: 1000 / avg(a),
        low: 1000 / avg(a.slice(Math.floor(0.99 * a.length))),
        p50: pct(0.5),
        p95: pct(0.95),
        p99: pct(0.99),
        ...Object.fromEntries(
          ["cpu", "submit", "sim", "gpu", "calls", "tri", "dpr"].map((k) => [
            k,
            avg(values(k)),
          ]),
        ),
        ...rr.info.memory,
        heap: performance.memory.usedJSHeapSize / 1048576,
        loaded,
        phase: state.match?.phase,
        winner: state.match?.winner,
        seconds: state.match?.seconds,
        view: state.view,
        hidden: document.hidden,
      };
    },
    [ms, force],
  );
  if (!stats.n || stats.hidden) throw new Error("No foreground frames");
  console.log(name, JSON.stringify(stats));
  fs.appendFileSync(out + ".jsonl", JSON.stringify({ name, ...stats }) + "\n");
}
async function shot(name) {
  await p.screenshot({ path: out + "-" + name + ".png" });
}
await p.evaluate(() => ctrl.configureSeed(12345));
if (!soak) {
  await p.evaluate(() => ctrl.view("all"));
  await sample("static", 4000, true);
  await shot("static");
  await p.evaluate(() => ctrl.view("top"));
  await sample("top", 4000, true);
  await shot("top");
  await p.evaluate(() => {
    ctrl.view("all");
    ctrl.view("third");
  });
  await p.keyboard.down("w");
  await sample("flight", 3000);
  await p.keyboard.up("w");
  await shot("flight");
  await p.evaluate(() => {
    ctrl.view("all");
    ctrl.observe("red-2027-infantry-03");
  });
  await new Promise((r) => setTimeout(r, 600));
  await shot("follow");
  await p.evaluate(() => {
    ctrl.takeControl();
    ctrl.start();
  });
  await p.waitForFunction(() => state.match.phase === "running");
  await shot("first");
  await p.evaluate(() => ctrl.move(1, { f: 1, r: 0 }, true));
  await sample("drive", 7000);
  await p.evaluate(() => {
    ctrl.move(1, null);
    ctrl.reset();
    ctrl.view("all");
    ctrl.configureSeed(12345);
  });
}
await p.evaluate(() => ctrl.start());
await p.waitForFunction(() => state.match.phase === "running");
await p.evaluate(() => {
  ctrl.director(false);
  ctrl.view("all");
});
if (soak) {
  for (let i = 0; i < 63; i++) {
    await sample("load" + i, 10000);
    if (await p.evaluate(() => state.match.phase === "finished")) {
      await shot("result" + i);
      await p.evaluate(() => {
        ctrl.reset();
        ctrl.configureSeed(12345);
        ctrl.start();
      });
      await p.waitForFunction(() => state.match.phase === "running");
      await p.evaluate(() => {
        ctrl.director(false);
        ctrl.view("all");
      });
    }
  }
} else {
  await new Promise((r) => setTimeout(r, 13000));
  await sample("combat", 10000);
  await shot("combat");
}

await p.evaluate(() => ctrl.dispose());
