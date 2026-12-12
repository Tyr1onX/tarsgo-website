import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { Group, PerspectiveCamera } from "three";
import { createOpeningSound, cue, end } from "../components/home-imprint/sound.ts";

test("the score follows the shot, rewinds, resyncs and releases on exit", async (t) => {
  const log = [];
  const param = {
    setTargetAtTime() {
      return this;
    },
    setValueAtTime() {
      return this;
    },
    linearRampToValueAtTime() {
      return this;
    },
    cancelScheduledValues() {},
  };
  function node() {
    return {
      gain: param,
      frequency: param,
      pan: param,
      Q: param,
      delayTime: param,
      connect(dest) {
        return dest;
      },
      disconnect() {},
      start(_, offset) {
        if (this.buffer?.duration === 21.1) log.push(offset);
      },
      stop() {
        if (this.buffer?.duration === 21.1) log.push("stop");
      },
    };
  }
  const ctx = {
    currentTime: 0,
    state: "running",
    sampleRate: 44100,
    createGain: node,
    createStereoPanner: node,
    createDelay: node,
    createOscillator: node,
    createBiquadFilter: node,
    createBufferSource: node,
    createBuffer: () => ({ getChannelData: () => new Float32Array(8), duration: 3 }),
    decodeAudioData: async () => ({ duration: 21.1 }),
    async resume() {
      this.state = "running";
    },
    async suspend() {
      this.state = "suspended";
    },
    async close() {
      this.state = "closed";
    },
  };
  const doc = Object.assign(new EventTarget(), { hidden: false });
  const { AudioContext, document, fetch } = globalThis;
  t.after(() => Object.assign(globalThis, { AudioContext, document, fetch }));
  globalThis.document = doc;
  globalThis.AudioContext = class {
    constructor() {
      return ctx;
    }
  };
  globalThis.fetch = async (url) => {
    const file = readFileSync(new URL("../../../../public" + url, import.meta.url));
    assert.ok(url.includes(createHash("sha256").update(file).digest("hex").slice(0, 8)));
    return new Response(file);
  };
  const car = new Group(),
    camera = new PerspectiveCamera();
  for (let i = 1; i <= 4; i++) {
    const wheel = new Group();
    wheel.name = "wheel-" + i;
    car.add(wheel);
  }
  const sound = createOpeningSound(() => assert.fail("failed loading score"));
  await new Promise((resolve) => setImmediate(resolve));
  const frame = (time, auto) => sound.frame(time, auto, car, car, camera);
  frame(4, false);
  frame(4, false);
  assert.deepEqual(log, []);
  frame(cue, true);
  ctx.currentTime = 1.01;
  frame(cue + 1, true);
  frame(cue + 0.5, false);
  assert.deepEqual(log, [0, "stop"]);
  frame(cue + 3, true);
  doc.hidden = true;
  doc.dispatchEvent(new Event("visibilitychange"));
  assert.equal(ctx.state, "suspended");
  doc.hidden = false;
  doc.dispatchEvent(new Event("visibilitychange"));
  frame(22.5, true);
  assert.deepEqual(log, [0, "stop", 3, "stop", 14.5]);
  sound.waiting();
  sound.film(0.5);
  assert.equal(log.at(-1), end - cue + 0.5);
  sound.dispose();
  doc.dispatchEvent(new Event("visibilitychange"));
  assert.equal(ctx.state, "closed");
});
