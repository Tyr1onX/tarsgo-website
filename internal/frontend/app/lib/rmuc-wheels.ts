import * as THREE from "three";

export type WheelRig = { axleYaw: number; steeringCenter?: [number, number, number] };

export function placePart(group: THREE.Group, pivot: THREE.Vector3, origin: THREE.Vector3) {
  group.position.copy(pivot).sub(origin);
  for (const child of group.children) child.position.sub(pivot);
}

export function mountCadWheel(
  robot: THREE.Group,
  wheel: THREE.Group,
  steer: THREE.Group,
  part: string,
  rig: WheelRig,
  origin: THREE.Vector3,
) {
  const bounds = new THREE.Box3().setFromObject(wheel),
    center = bounds.getCenter(new THREE.Vector3());
  const size = bounds.getSize(new THREE.Vector3()),
    { axleYaw, steeringCenter } = rig;
  const mount = steeringCenter ? new THREE.Vector3(...steeringCenter) : origin;
  placePart(wheel, center, mount);
  const display = new THREE.Group();
  display.rotation.y = -axleYaw;
  for (const child of [...wheel.children]) display.add(child);
  wheel.add(display);
  wheel.name = part;
  wheel.rotation.order = "YXZ";
  wheel.rotation.y = axleYaw;
  wheel.userData.rollRadius = size.y / 2;
  if (steeringCenter) {
    steer.name = part.replace("wheel", "steer");
    placePart(steer, mount, origin);
    steer.add(wheel);
    robot.add(steer);
  } else robot.add(wheel);

  return { center, bounds };
}

export function updateRobotWheels(
  wheels: readonly THREE.Object3D[],
  radius: number,
  scale: number,
  dx: number,
  dz: number,
  yaw: number,
  yawChange: number,
  dt: number,
) {
  const sin = Math.sin(yaw - yawChange / 2),
    cos = Math.cos(yaw - yawChange / 2);
  const x = cos * dx - sin * dz,
    z = sin * dx + cos * dz;
  for (const wheel of wheels) {
    const rollRadius = wheel.userData.rollRadius as number | undefined;
    if (!rollRadius) {
      // Keep the procedural exhibit's fixed-wheel animation.
      const forward = -Math.sin(yaw) * dx - Math.cos(yaw) * dz;
      const lateral = Math.cos(yaw) * dx - Math.sin(yaw) * dz;
      wheel.rotation.x +=
        (forward +
          Math.sign(wheel.position.x * wheel.position.z) * lateral +
          wheel.position.x * scale * yawChange) /
        radius;
      continue;
    }
    const steer = wheel.parent?.name.startsWith("steer-") ? wheel.parent : null;
    const anchor = steer ?? wheel;
    const localX = x + anchor.position.z * scale * yawChange,
      localZ = z - anchor.position.x * scale * yawChange;
    if (steer && Math.hypot(localX, localZ) > 1e-6) {
      const turn = Math.atan2(-localX, -localZ) - wheel.rotation.y - steer.rotation.y;
      // Orient the wheel line via the shortest turn. Reverse rolling takes
      // up the opposite direction without flipping the steering carrier.
      const shortest = Math.atan2(Math.sin(2 * turn), Math.cos(2 * turn)) / 2;
      const travel = 8 * dt; // display response, in radians per simulation second
      steer.rotation.y += THREE.MathUtils.clamp(shortest, -travel, travel);
    }
    const heading = wheel.rotation.y + (steer?.rotation.y ?? 0);
    wheel.rotation.x += (Math.sin(heading) * localX + Math.cos(heading) * localZ) / (rollRadius * scale);
  }
}
