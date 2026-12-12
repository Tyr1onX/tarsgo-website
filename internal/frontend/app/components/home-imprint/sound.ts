import type { Group, Object3D, PerspectiveCamera } from "three";

export type OpeningSound = ReturnType<typeof createOpeningSound>;

// Time zero in the recording is the takeover from manual scrolling.
// The last bars blend into the instrumental pickup of hero-showreel-005cfe69,
// fading before its first spoken word. The original video stays muted.
export const cue = 8,
  end = 25.6;
const strikes = [
  [0.74, 220],
  [1.7, 330],
  [2.4, 440],
  [2.95, 660],
  [3.5, 880],
  [4.05, 660],
  [4.6, 330],
  [5.15, 440],
  [5.7, 660],
  [6.85, 110],
  [7.62, 220],
];

export function createOpeningSound(onFailure: () => void) {
  const ctx = new AudioContext();
  const controller = new AbortController();
  const { signal } = controller;
  const master = ctx.createGain();
  master.gain.value = 0.58;
  master.connect(ctx.destination);
  const fail = () => {
    if (!signal.aborted) onFailure();
  };
  void ctx.resume().catch(fail);
  let score: AudioBuffer | undefined;
  void fetch("/assets/audio/changbai-427eba01.mp3", { signal })
    .then((response) => response.arrayBuffer())
    .then((bytes) => ctx.decodeAudioData(bytes))
    .then((buffer) => {
      if (!signal.aborted) score = buffer;
    })
    .catch(fail);

  const noise = ctx.createBuffer(1, ctx.sampleRate * 3, ctx.sampleRate);
  const data = noise.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;

  function voice(hz: number, pan: number, q?: number) {
    const gain = ctx.createGain(),
      stereo = ctx.createStereoPanner();
    gain.gain.value = 0;
    stereo.pan.value = pan;
    gain.connect(stereo).connect(master);
    let frequency: AudioParam;
    if (q) {
      const source = ctx.createBufferSource(),
        filter = ctx.createBiquadFilter();
      source.buffer = noise;
      source.loop = true;
      filter.type = "bandpass";
      filter.Q.value = q;
      frequency = filter.frequency;
      source.connect(filter).connect(gain);
      source.start(0, Math.random() * noise.duration);
    } else {
      const source = ctx.createOscillator();
      frequency = source.frequency;
      source.connect(gain);
      source.start();
    }
    frequency.value = hz;
    return (level: number, pitch = hz, side = pan) => {
      const now = ctx.currentTime;
      gain.gain.setTargetAtTime(level, now, 0.045);
      frequency.setTargetAtTime(pitch, now, 0.055);
      stereo.pan.setTargetAtTime(side, now, 0.06);
    };
  }

  // One quiet, early reflection from the opposite bank.
  const reflection = ctx.createDelay();
  reflection.delayTime.value = 0.213;
  const returnLevel = ctx.createGain();
  returnLevel.gain.value = 0.22;
  reflection.connect(returnLevel).connect(master);

  // A short attack and inharmonic partials give each group of leaves one brass resonance.
  function ring(hz: number, side: number, level: number) {
    const now = ctx.currentTime,
      pan = ctx.createStereoPanner();
    pan.pan.value = side;
    pan.connect(master);
    pan.connect(reflection);
    const brush = ctx.createBufferSource(),
      edge = ctx.createBiquadFilter(),
      strike = ctx.createGain();
    brush.buffer = noise;
    edge.type = "bandpass";
    edge.frequency.value = 2450 + hz;
    edge.Q.value = 2;
    strike.gain.setValueAtTime(level * 1.1, now).setTargetAtTime(0, now, 0.023);
    brush.connect(edge).connect(strike).connect(pan);
    brush.start(now, 0.5, 0.19);
    for (const [ratio, strength, decay] of [
      [1, 1, 0.43],
      [2.006, 0.43, 0.26],
      [2.78, 0.2, 0.19],
      [4.07, 0.22, 0.125],
      [6.28, 0.125, 0.055],
    ]) {
      const tone = ctx.createOscillator(),
        gain = ctx.createGain();
      tone.frequency.value = hz * ratio;
      gain.gain
        .setValueAtTime(0, now)
        .linearRampToValueAtTime(level * strength, now + 0.006)
        .setTargetAtTime(0, now + 0.006, decay);
      tone.connect(gain).connect(pan);
      tone.start();
      tone.stop(now + decay * 8);
    }
  }

  const wind = voice(230, -0.51, 1.16),
    mist = voice(1300, 0.62, 1.35);
  const basin = voice(110, -0.14),
    overtone = voice(165, 0.24);
  const induction = voice(70, 0, 5);
  function motor() {
    const tyre = voice(200, 0, 0.84),
      whine = voice(330, 0, 16);
    const drive = voice(145, 0);
    let wheels: { wheel: Object3D; spin: number; turn: number }[] = [];
    return (body: Group, camera: PerspectiveCamera, dt: number, forward: boolean) => {
      if (!wheels.length) {
        wheels = [1, 2, 3, 4].map((i) => {
          const wheel = body.getObjectByName("wheel-" + i)!;
          return { wheel, spin: wheel.rotation.x, turn: wheel.parent!.rotation.y };
        });
      }
      let travel = 0,
        rotation = 0;
      for (const joint of wheels) {
        const spin = joint.wheel.rotation.x,
          turn = joint.wheel.parent!.rotation.y;
        travel += Math.abs(spin - joint.spin);
        rotation += Math.abs(turn - joint.turn);
        joint.spin = spin;
        joint.turn = turn;
      }
      const speed = Math.min(1, travel / (4 * dt * 12));
      const steer = Math.min(1, rotation / (4 * dt * 0.62));
      const delta = body.position.clone().sub(camera.position);
      const distance = delta.length(),
        right = camera.matrixWorld.elements;
      const side = (delta.x * right[0] + delta.y * right[1] + delta.z * right[2]) / Math.max(0.01, distance);
      const near = (forward ? 2 : 0.78) / (1 + distance);
      tyre(0.46 * speed * near, 175 + 310 * speed, side);
      drive((0.072 * speed + 0.037 * steer) * near, 99 + speed * 218 + steer * 163, side);
      whine((0.96 * speed + 1.08 * steer) * near, 290 + speed * 580 + steer * 490, side);
    };
  }
  const lead = motor(),
    mate = motor();
  let track: AudioBufferSourceNode | undefined,
    started = 0;
  const music = ctx.createGain();
  music.connect(master);
  function sync(offset: number) {
    const now = ctx.currentTime;
    // Ordinary animation-frame jitter must not restart the recording.
    if (track && offset >= 0 && Math.abs(now - started - offset) < 0.085) return;
    if (track) {
      music.gain.setTargetAtTime(0, now, 0.009);
      track.stop(now + 0.035);
      track = undefined;
    }
    if (!score || offset < 0 || offset >= score.duration) return;
    track = ctx.createBufferSource();
    track.buffer = score;
    track.connect(music);
    music.gain.cancelScheduledValues(now);
    music.gain.setValueAtTime(0, now).linearRampToValueAtTime(1, now + 0.045);
    started = now - offset;
    track.start(now, offset);
  }
  document.addEventListener(
    "visibilitychange",
    () => {
      if (document.hidden) {
        sync(-1);
        void ctx.suspend().catch(fail);
      } else void ctx.resume().catch(fail);
    },
    { signal },
  );

  let last: number | undefined,
    previous = 0;
  return {
    frame(t: number, auto: boolean, main: Group, partner: Group, camera: PerspectiveCamera) {
      if (document.hidden || ctx.state !== "running") return;
      const now = ctx.currentTime,
        dt = Math.max(0.001, now - previous);
      const forward = t >= (last ?? t);
      const air = Math.max(0, 1 - t / 10);
      const swell = 0.72 + 0.21 * Math.sin(now * 0.71) + 0.07 * Math.sin(now * 1.7);
      wind(0.32 * air * swell, 138 + 87 * swell);
      mist(0.049 * air * (1.2 - 0.65 * swell), 760 + swell * 615);
      basin(0.081 * air, 110 + 0.18 * Math.sin(now * 0.5));
      overtone(0.061 * air * swell);
      induction(Math.max(0, 1 - Math.abs(t - 7.5) / 2.9) * 0.57, 77 + 24 * t);
      if (last === undefined && t < 0.74) ring(330, -0.32, 0.076);
      if (last !== undefined) {
        for (const [at, hz] of strikes) {
          if (forward ? last < at && at <= t : t <= at && at < last)
            ring(hz, 0.57 * Math.sin(at * 2.9), forward ? 0.092 : 0.049);
        }
      }
      if (t > cue || (last ?? 0) > cue) {
        lead(main, camera, dt, forward);
        mate(partner, camera, dt, forward);
      }
      sync(auto ? Math.max(0, t - cue) : -1);
      last = t;
      previous = now;
    },
    waiting() {
      sync(-1);
    },
    film(elapsed: number) {
      if (!document.hidden) sync(end - cue + elapsed);
    },
    dispose() {
      controller.abort();
      master.disconnect();
      void ctx.close();
    },
  };
}
