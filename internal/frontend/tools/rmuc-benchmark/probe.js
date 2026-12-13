// Browser-only instrumentation. Never included by the application.

import { mountArena } from "../../app/lib/rmuc-3d-scene";
const noop = () => {};
const run = () => {
  window.loaded = 0;
  let base = performance.now();
  window.ctrl = mountArena(
    document.querySelector("div"),
    { quality: "auto", muted: true, volume: 0, sensitivity: 1, invertY: false },
    noop,
    () => (window.loaded = performance.now() - base),
    console.error,
    (s) => (window.state = s),
    noop,
    noop,
    noop,
  );
};
window.rows = [];
window.sim = 0;
window.ticks = 0;
let pending = [],
  ext,
  gl,
  q,
  last = 0;
window.before = (r, s, c, t) => {
  window.rr = r;
  gl = r.getContext();
  ext = gl.getExtension("EXT_disjoint_timer_query_webgl2");
  if (
    ext &&
    pending.length &&
    gl.getQueryParameter(pending[0][0], gl.QUERY_RESULT_AVAILABLE)
  ) {
    let [query, row] = pending.shift();
    if (!gl.getParameter(ext.GPU_DISJOINT_EXT))
      row.gpu = gl.getQueryParameter(query, gl.QUERY_RESULT) / 1e6;
    gl.deleteQuery(query);
  }
  q = null;
  if (
    ext &&
    pending.length < 6 &&
    !gl.getQuery(ext.TIME_ELAPSED_EXT, gl.CURRENT_QUERY)
  ) {
    q = gl.createQuery();
    gl.beginQuery(ext.TIME_ELAPSED_EXT, q);
  }
  window.begin = performance.now();
};
window.after = (t) => {
  let now = performance.now();
  if (q) gl.endQuery(ext.TIME_ELAPSED_EXT);
  let row = {
    at: now,
    ms: now - last,
    cpu: now - t + sim,
    submit: now - begin,
    sim,
    ticks,
    calls: rr.info.render.calls,
    tri: rr.info.render.triangles,
    dpr: rr.getPixelRatio(),
  };
  if (q) pending.push([q, row]);
  rows.push(row);
  last = now;
  window.sim = window.ticks = 0;
};
run();
