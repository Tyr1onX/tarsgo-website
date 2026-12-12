import * as T from "three";
import { mountCadWheel, updateRobotWheels, type WheelRig } from "../../lib/rmuc-wheels.ts";

const { lerp, smoothstep } = T.MathUtils;
const scale = 1.55;
const samples = 384;

// Parameterize the bend by distance along the lane. Both cars clear the
// raised centre island before converging; the slope stays finite at rest.
function route(lead: boolean, u: number) {
  const bend = Math.max(0, (u - 0.55) / 0.45) ** 3;
  return lead
    ? { x: 4.48 * u, z: -0.86 * bend, yaw: -0.15 + 0.27 * bend }
    : { x: 4.37 * u - 0.23, z: -3.43 + 0.84 * bend, yaw: 0.13 - 0.29 * bend };
}

export function prepareDrive(body: T.Group, model: T.Group, number: "03" | "04") {
  const lead = number === "04";
  const launch = lead ? 10.85 : 12.98;
  const stop = lead ? 17.55 : 17.65;
  const rig: WheelRig[] = model.userData.wheelRig;
  const origin = new T.Vector3();
  const wheels = rig.map((mount, index) => {
    const wheel = new T.Group(),
      steer = new T.Group();
    const part = "wheel-" + (index + 1);
    for (const mesh of [...model.children]) {
      if (mesh.name.startsWith(part + "-")) wheel.add(mesh);
      if (mesh.name.startsWith("steer-" + (index + 1) + "-")) steer.add(mesh);
    }
    mountCadWheel(model, wheel, steer, part, mount, origin);
    // Signed axial offset of the hub from the steering axis. Turning the
    // carrier also rolls the offset tyre a short distance along its tangent.
    const offset = mount.steeringCenter
      ? wheel.position.x * Math.cos(mount.axleYaw) - wheel.position.z * Math.sin(mount.axleYaw)
      : 0;
    return { wheel, steer, offset, spin: new Float32Array(samples + 1), turn: new Float32Array(samples + 1) };
  });
  model.scale.setScalar(scale);

  // Integrate the shared RMUC contact projection once, never in a display frame.
  const rolling = wheels.map((w) => w.wheel);
  const start = route(lead, 0);
  let prev = start;
  for (let i = 1; i <= samples; i++) {
    const next = route(lead, i / samples);
    const dx = next.x - prev.x,
      dz = next.z - prev.z;
    // The first tangent is acquired while parked. Subsequent intervals use
    // the minimum travel time (peak smoothstep speed is 1.5 times mean).
    const dt = i === 1 ? launch - 8.55 : (stop - launch) / (1.5 * samples);
    updateRobotWheels(rolling, 0, scale, dx, dz, next.yaw, next.yaw - prev.yaw, dt);
    for (const { wheel, steer, spin, turn } of wheels) {
      turn[i] = steer.rotation.y;
      if (i === 1) turn[0] = turn[i];
      spin[i] = wheel.rotation.x;
    }
    prev = next;
  }

  return (t: number) => {
    const u = smoothstep(t, launch, stop);
    const { x, z, yaw } = route(lead, u);
    const emerge = lead ? smoothstep(t, 4.05, 5.5) : smoothstep(t, 11.45, 12.98);
    // Opposite crossfalls measured on the two floor faces in the arena GLB.
    const slope = lead ? 0.0261 : -0.0261;
    const deck = smoothstep(t, 13.2, 13.36);
    const height = 0.0005 - slope * (lead ? z : z + 3.4);
    body.visible = emerge > 0;
    body.position.set(x, (lead ? 0.75 : 0.55) * (emerge - 1) + height * deck, z);
    body.rotation.set(Math.atan(slope) * deck, yaw, 0);
    const i = Math.min(samples - 1, Math.floor(u * samples));
    const k = u * samples - i;
    const align = smoothstep(t, 8.55, 10.75);
    for (const { wheel, steer, offset, spin, turn } of wheels) {
      steer.rotation.y = align * lerp(turn[i], turn[i + 1], k);
      wheel.rotation.x =
        lerp(spin[i], spin[i + 1], k) -
        (offset * (yaw - start.yaw + steer.rotation.y)) / wheel.userData.rollRadius;
    }
  };
}
