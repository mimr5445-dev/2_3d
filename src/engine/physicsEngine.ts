import * as CANNON from "cannon-es";
import * as THREE from "three";
import type { EntityPhysics, Vec3 } from "./types";
import type { UfuqEventBus } from "./eventBus";

export interface DebrisItem {
  id: string;
  body: CANNON.Body;
  mesh: THREE.Mesh;
}

/**
 * Real-time rigid-body physics powered by cannon-es.
 * Supports gravity, friction, restitution, entity colliders, dynamic debris,
 * collision events wired into the Unified Event Bus, and radial blast impulses.
 */
export class UfuqPhysicsEngine {
  public readonly world: CANNON.World;
  public readonly debrisGroup = new THREE.Group();
  private entityBodies = new Map<string, CANNON.Body>();
  private debris: DebrisItem[] = [];
  private groundBody: CANNON.Body;
  private defaultMat: CANNON.Material;
  private lastImpactAt = 0;

  constructor(private bus: UfuqEventBus) {
    this.world = new CANNON.World({
      gravity: new CANNON.Vec3(0, -9.81, 0),
    });
    this.world.broadphase = new CANNON.SAPBroadphase(this.world);
    this.world.allowSleep = true;

    this.defaultMat = new CANNON.Material("default");
    const contact = new CANNON.ContactMaterial(this.defaultMat, this.defaultMat, {
      friction: 0.65,
      restitution: 0.25,
    });
    this.world.addContactMaterial(contact);

    this.groundBody = new CANNON.Body({
      type: CANNON.Body.STATIC,
      shape: new CANNON.Plane(),
      material: this.defaultMat,
    });
    this.groundBody.quaternion.setFromEuler(-Math.PI / 2, 0, 0);
    this.world.addBody(this.groundBody);

    this.debrisGroup.name = "UFUQ_PhysicsDebris";
  }

  setGravity(y: number): void {
    this.world.gravity.set(0, y, 0);
  }

  upsertEntityBody(
    id: string,
    cfg: EntityPhysics,
    pos: Vec3,
    rotDeg: Vec3,
    halfExtents: Vec3
  ): void {
    this.removeEntityBody(id);
    if (cfg.type === "none") return;

    const hx = Math.max(0.25, halfExtents[0]);
    const hy = Math.max(0.25, halfExtents[1]);
    const hz = Math.max(0.25, halfExtents[2]);

    const shape =
      cfg.shape === "sphere"
        ? new CANNON.Sphere(Math.max(hx, hy, hz) * 0.7)
        : new CANNON.Box(new CANNON.Vec3(hx, hy, hz));

    const bodyType =
      cfg.type === "dynamic"
        ? CANNON.Body.DYNAMIC
        : cfg.type === "kinematic"
          ? CANNON.Body.KINEMATIC
          : CANNON.Body.STATIC;

    const body = new CANNON.Body({
      mass: cfg.type === "dynamic" ? Math.max(0.5, cfg.mass) : 0,
      type: bodyType,
      shape,
      material: this.defaultMat,
      linearDamping: 0.12,
      angularDamping: 0.18,
    });

    body.position.set(pos[0], pos[1] + hy, pos[2]);
    body.quaternion.setFromEuler(
      THREE.MathUtils.degToRad(rotDeg[0]),
      THREE.MathUtils.degToRad(rotDeg[1]),
      THREE.MathUtils.degToRad(rotDeg[2]),
      "YXZ"
    );

    if (cfg.type === "dynamic") {
      body.addEventListener("collide", (ev: { contact: CANNON.ContactEquation }) => {
        const v = Math.abs(ev.contact.getImpactVelocityAlongNormal());
        if (v > 2.2 && performance.now() - this.lastImpactAt > 90) {
          this.lastImpactAt = performance.now();
          this.bus.emit({
            type: "physics:collision",
            time: 0,
            position: [body.position.x, body.position.y, body.position.z],
            intensity: Math.min(1, v / 12),
            targetId: id,
          });
        }
      });
    }

    this.world.addBody(body);
    this.entityBodies.set(id, body);
  }

  removeEntityBody(id: string): void {
    const b = this.entityBodies.get(id);
    if (!b) return;
    this.world.removeBody(b);
    this.entityBodies.delete(id);
  }

  getEntityBody(id: string): CANNON.Body | undefined {
    return this.entityBodies.get(id);
  }

  syncKinematic(id: string, pos: Vec3, rotDeg: Vec3, halfY: number): void {
    const b = this.entityBodies.get(id);
    if (!b || b.type !== CANNON.Body.KINEMATIC) return;
    b.position.set(pos[0], pos[1] + halfY, pos[2]);
    b.quaternion.setFromEuler(
      THREE.MathUtils.degToRad(rotDeg[0]),
      THREE.MathUtils.degToRad(rotDeg[1]),
      THREE.MathUtils.degToRad(rotDeg[2]),
      "YXZ"
    );
  }

  applyImpulse(id: string, impulse: Vec3): void {
    const b = this.entityBodies.get(id);
    if (!b || b.type !== CANNON.Body.DYNAMIC) return;
    b.wakeUp();
    b.applyImpulse(new CANNON.Vec3(impulse[0], impulse[1], impulse[2]));
  }

  applyRadialExplosion(origin: Vec3, radius = 14, force = 26): void {
    const o = new CANNON.Vec3(origin[0], origin[1], origin[2]);
    const allBodies = [
      ...this.entityBodies.values(),
      ...this.debris.map((d) => d.body),
    ];
    for (const b of allBodies) {
      if (b.type !== CANNON.Body.DYNAMIC) continue;
      const diff = b.position.vsub(o);
      const dist = diff.length();
      if (dist > radius || dist < 0.01) continue;
      const falloff = 1 - dist / radius;
      diff.normalize();
      diff.y += 0.65;
      diff.normalize();
      const mag = force * falloff * Math.max(1, b.mass * 0.55);
      b.wakeUp();
      b.applyImpulse(diff.scale(mag));
    }
  }

  /**
   * Spawns realistic PBR-shaded dynamic supply crates / rock debris for live
   * gravity, bounce, friction, collision-sound, and explosion-blast testing.
   */
  spawnDebrisCluster(center: Vec3 = [0, 5.5, 0], count = 6): void {
    // Keep total debris bounded for mobile performance
    while (this.debris.length + count > 28) {
      const oldest = this.debris.shift();
      if (oldest) {
        this.world.removeBody(oldest.body);
        this.debrisGroup.remove(oldest.mesh);
        oldest.mesh.geometry.dispose();
        (oldest.mesh.material as THREE.Material).dispose();
      }
    }

    const palette = ["#475569", "#78533a", "#334155", "#92400e", "#52525b"];
    for (let i = 0; i < count; i++) {
      const isBarrel = i % 3 === 0;
      const sx = 0.42 + Math.random() * 0.36;
      const sy = isBarrel ? 0.78 : 0.42 + Math.random() * 0.36;
      const sz = 0.42 + Math.random() * 0.36;

      const geo = isBarrel
        ? new THREE.CylinderGeometry(sx * 0.55, sx * 0.55, sy, 14)
        : new THREE.BoxGeometry(sx, sy, sz);
      const mat = new THREE.MeshStandardMaterial({
        color: palette[i % palette.length],
        roughness: isBarrel ? 0.42 : 0.72,
        metalness: isBarrel ? 0.68 : 0.25,
      });
      const mesh = new THREE.Mesh(geo, mat);
      mesh.castShadow = true;
      mesh.receiveShadow = true;

      const px = center[0] + (Math.random() - 0.5) * 3.2;
      const py = center[1] + i * 0.95 + Math.random() * 1.2;
      const pz = center[2] + (Math.random() - 0.5) * 3.2;

      const body = new CANNON.Body({
        mass: isBarrel ? 18 : 12,
        shape: isBarrel
          ? new CANNON.Cylinder(sx * 0.55, sx * 0.55, sy, 10)
          : new CANNON.Box(new CANNON.Vec3(sx / 2, sy / 2, sz / 2)),
        position: new CANNON.Vec3(px, py, pz),
        material: this.defaultMat,
        linearDamping: 0.08,
        angularDamping: 0.14,
      });
      body.angularVelocity.set(
        (Math.random() - 0.5) * 4,
        (Math.random() - 0.5) * 4,
        (Math.random() - 0.5) * 4
      );
      body.addEventListener("collide", (ev: { contact: CANNON.ContactEquation }) => {
        const v = Math.abs(ev.contact.getImpactVelocityAlongNormal());
        if (v > 2.5 && performance.now() - this.lastImpactAt > 85) {
          this.lastImpactAt = performance.now();
          this.bus.emit({
            type: "physics:collision",
            time: 0,
            position: [body.position.x, body.position.y, body.position.z],
            intensity: Math.min(1, v / 11),
          });
        }
      });

      this.world.addBody(body);
      this.debrisGroup.add(mesh);
      this.debris.push({ id: `deb_${Date.now()}_${i}`, body, mesh });
    }
  }

  clearDebris(): void {
    for (const d of this.debris) {
      this.world.removeBody(d.body);
      this.debrisGroup.remove(d.mesh);
      d.mesh.geometry.dispose();
      (d.mesh.material as THREE.Material).dispose();
    }
    this.debris = [];
  }

  step(dt: number, timeScale = 1): void {
    const clamped = Math.min(dt, 0.05) * timeScale;
    if (clamped <= 0) return;
    this.world.step(1 / 60, clamped, 3);

    for (const d of this.debris) {
      d.mesh.position.set(d.body.position.x, d.body.position.y, d.body.position.z);
      d.mesh.quaternion.set(
        d.body.quaternion.x,
        d.body.quaternion.y,
        d.body.quaternion.z,
        d.body.quaternion.w
      );
    }
  }

  getBodyCount(): number {
    return this.world.bodies.length;
  }

  dispose(): void {
    this.clearDebris();
    for (const id of [...this.entityBodies.keys()]) this.removeEntityBody(id);
  }
}
