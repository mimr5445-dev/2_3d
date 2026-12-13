import * as THREE from "three";
import type { Vec3, WeatherType } from "./types";

interface Particle {
  active: boolean;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  age: number;
  life: number;
  sizeStart: number;
  sizeEnd: number;
  colorStart: THREE.Color;
  colorEnd: THREE.Color;
  gravity: number;
  drag: number;
  sprite: THREE.Sprite;
  additive: boolean;
}

interface Shockwave {
  mesh: THREE.Mesh;
  age: number;
  life: number;
  maxScale: number;
}

function createSoftParticleTexture(kind: "smoke" | "glow"): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d")!;
  const half = size / 2;
  const grad = ctx.createRadialGradient(half, half, 0, half, half, half);
  if (kind === "glow") {
    grad.addColorStop(0, "rgba(255,255,255,1)");
    grad.addColorStop(0.28, "rgba(255,230,170,0.85)");
    grad.addColorStop(0.6, "rgba(255,140,40,0.28)");
    grad.addColorStop(1, "rgba(0,0,0,0)");
  } else {
    grad.addColorStop(0, "rgba(255,255,255,0.65)");
    grad.addColorStop(0.45, "rgba(220,220,220,0.32)");
    grad.addColorStop(0.8, "rgba(180,180,180,0.08)");
    grad.addColorStop(1, "rgba(0,0,0,0)");
  }
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  return tex;
}

export class UfuqVfxEngine {
  public readonly group = new THREE.Group();
  private pool: Particle[] = [];
  private shockwaves: Shockwave[] = [];
  private flashLight: THREE.PointLight;
  private flashTimer = 0;
  private smokeTex: THREE.CanvasTexture;
  private glowTex: THREE.CanvasTexture;
  private weatherPoints: THREE.Points;
  private weatherGeo: THREE.BufferGeometry;
  private weatherMat: THREE.PointsMaterial;
  private weatherType: WeatherType = "clear";
  private weatherIntensity = 0;
  private weatherCount = 700;
  private maxPool = 220;

  constructor() {
    this.group.name = "UFUQ_VFX";
    this.smokeTex = createSoftParticleTexture("smoke");
    this.glowTex = createSoftParticleTexture("glow");

    this.flashLight = new THREE.PointLight("#ff9a3c", 0, 32, 1.8);
    this.flashLight.position.set(0, -100, 0);
    this.group.add(this.flashLight);

    // Pre-allocate particle sprite pool for zero-GC mobile performance
    for (let i = 0; i < this.maxPool; i++) {
      const mat = new THREE.SpriteMaterial({
        map: this.smokeTex,
        transparent: true,
        depthWrite: false,
        opacity: 0,
      });
      const sprite = new THREE.Sprite(mat);
      sprite.visible = false;
      this.group.add(sprite);
      this.pool.push({
        active: false,
        pos: new THREE.Vector3(),
        vel: new THREE.Vector3(),
        age: 0,
        life: 1,
        sizeStart: 1,
        sizeEnd: 2,
        colorStart: new THREE.Color("#ffffff"),
        colorEnd: new THREE.Color("#333333"),
        gravity: 0,
        drag: 0.98,
        sprite,
        additive: false,
      });
    }

    // Global weather layer (rain / snow / dust storm)
    this.weatherGeo = new THREE.BufferGeometry();
    const arr = new Float32Array(this.weatherCount * 3);
    for (let i = 0; i < this.weatherCount; i++) {
      arr[i * 3] = (Math.random() - 0.5) * 60;
      arr[i * 3 + 1] = Math.random() * 24;
      arr[i * 3 + 2] = (Math.random() - 0.5) * 60;
    }
    this.weatherGeo.setAttribute("position", new THREE.BufferAttribute(arr, 3));
    this.weatherMat = new THREE.PointsMaterial({
      color: "#d8c3a5",
      size: 0.16,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      map: this.smokeTex,
    });
    this.weatherPoints = new THREE.Points(this.weatherGeo, this.weatherMat);
    this.weatherPoints.frustumCulled = false;
    this.group.add(this.weatherPoints);
  }

  setWeather(type: WeatherType, intensity: number): void {
    this.weatherType = type;
    this.weatherIntensity = Math.max(0, Math.min(1, intensity));
    if (type === "clear" || this.weatherIntensity <= 0.01) {
      this.weatherPoints.visible = false;
      return;
    }
    this.weatherPoints.visible = true;
    if (type === "rain") {
      this.weatherMat.color.set("#a5d8ff");
      this.weatherMat.size = 0.14;
      this.weatherMat.opacity = 0.55 * this.weatherIntensity;
    } else if (type === "snow") {
      this.weatherMat.color.set("#f8fafc");
      this.weatherMat.size = 0.24;
      this.weatherMat.opacity = 0.78 * this.weatherIntensity;
    } else {
      // dust_storm
      this.weatherMat.color.set("#d9a973");
      this.weatherMat.size = 0.48;
      this.weatherMat.opacity = 0.36 * this.weatherIntensity;
    }
  }

  private acquire(): Particle | null {
    for (const p of this.pool) {
      if (!p.active) return p;
    }
    return null;
  }

  private spawn(opts: {
    pos: Vec3;
    vel: Vec3;
    life: number;
    sizeStart: number;
    sizeEnd: number;
    colorStart: string;
    colorEnd: string;
    gravity?: number;
    drag?: number;
    additive?: boolean;
  }): void {
    const p = this.acquire();
    if (!p) return;
    p.active = true;
    p.age = 0;
    p.life = opts.life;
    p.pos.set(opts.pos[0], opts.pos[1], opts.pos[2]);
    p.vel.set(opts.vel[0], opts.vel[1], opts.vel[2]);
    p.sizeStart = opts.sizeStart;
    p.sizeEnd = opts.sizeEnd;
    p.colorStart.set(opts.colorStart);
    p.colorEnd.set(opts.colorEnd);
    p.gravity = opts.gravity ?? 0;
    p.drag = opts.drag ?? 0.98;
    p.additive = Boolean(opts.additive);

    const mat = p.sprite.material as THREE.SpriteMaterial;
    mat.map = p.additive ? this.glowTex : this.smokeTex;
    mat.blending = p.additive ? THREE.AdditiveBlending : THREE.NormalBlending;
    mat.color.copy(p.colorStart);
    mat.opacity = 1;
    p.sprite.position.copy(p.pos);
    p.sprite.scale.setScalar(p.sizeStart);
    p.sprite.visible = true;
  }

  triggerExplosion(pos: Vec3, intensity = 1): void {
    // Dynamic flash light
    this.flashLight.position.set(pos[0], pos[1] + 1.5, pos[2]);
    this.flashLight.intensity = 65 * intensity;
    this.flashTimer = 0.45;

    // Expanding shockwave ring
    const ringGeo = new THREE.RingGeometry(0.4, 0.85, 32);
    ringGeo.rotateX(-Math.PI / 2);
    const ringMat = new THREE.MeshBasicMaterial({
      color: "#ffb347",
      transparent: true,
      opacity: 0.85,
      side: THREE.DoubleSide,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const ring = new THREE.Mesh(ringGeo, ringMat);
    ring.position.set(pos[0], pos[1] + 0.15, pos[2]);
    this.group.add(ring);
    this.shockwaves.push({
      mesh: ring,
      age: 0,
      life: 0.65,
      maxScale: 9 * intensity,
    });

    // Fireball core
    for (let i = 0; i < 22; i++) {
      const a = Math.random() * Math.PI * 2;
      const spd = (1.5 + Math.random() * 4.5) * intensity;
      this.spawn({
        pos: [
          pos[0] + (Math.random() - 0.5) * 0.6,
          pos[1] + 0.4 + Math.random() * 0.6,
          pos[2] + (Math.random() - 0.5) * 0.6,
        ],
        vel: [Math.cos(a) * spd, 2 + Math.random() * 5.5, Math.sin(a) * spd],
        life: 0.45 + Math.random() * 0.45,
        sizeStart: 1.4 * intensity,
        sizeEnd: 4.2 * intensity,
        colorStart: "#fff3b0",
        colorEnd: "#d9480f",
        gravity: 1.2,
        drag: 0.92,
        additive: true,
      });
    }

    // Rising dark smoke plume
    for (let i = 0; i < 24; i++) {
      const a = Math.random() * Math.PI * 2;
      const spd = (0.8 + Math.random() * 2.8) * intensity;
      this.spawn({
        pos: [
          pos[0] + (Math.random() - 0.5) * 1.1,
          pos[1] + 0.5,
          pos[2] + (Math.random() - 0.5) * 1.1,
        ],
        vel: [Math.cos(a) * spd, 1.8 + Math.random() * 3.8, Math.sin(a) * spd],
        life: 1.6 + Math.random() * 1.8,
        sizeStart: 1.8 * intensity,
        sizeEnd: 6.2 * intensity,
        colorStart: "#3b3532",
        colorEnd: "#1b1918",
        gravity: 0.6,
        drag: 0.96,
        additive: false,
      });
    }

    // Flying sparks
    this.triggerSparks(pos, intensity * 1.2, 24);
  }

  triggerSparks(pos: Vec3, intensity = 1, count = 16): void {
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const spd = (2.5 + Math.random() * 7) * intensity;
      this.spawn({
        pos: [pos[0], pos[1] + 0.25, pos[2]],
        vel: [Math.cos(a) * spd, 2.5 + Math.random() * 6, Math.sin(a) * spd],
        life: 0.4 + Math.random() * 0.55,
        sizeStart: 0.28,
        sizeEnd: 0.05,
        colorStart: "#fef08a",
        colorEnd: "#ea580c",
        gravity: -11,
        drag: 0.98,
        additive: true,
      });
    }
  }

  triggerDust(pos: Vec3, intensity = 1, count = 10): void {
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const spd = (0.5 + Math.random() * 2.2) * intensity;
      this.spawn({
        pos: [
          pos[0] + (Math.random() - 0.5) * 0.8,
          pos[1] + 0.15,
          pos[2] + (Math.random() - 0.5) * 0.8,
        ],
        vel: [Math.cos(a) * spd, 0.5 + Math.random() * 1.3, Math.sin(a) * spd],
        life: 0.9 + Math.random() * 1.0,
        sizeStart: 0.8 * intensity,
        sizeEnd: 2.8 * intensity,
        colorStart: "#c99f72",
        colorEnd: "#9a7450",
        gravity: 0.15,
        drag: 0.95,
        additive: false,
      });
    }
  }

  emitContinuous(
    type: "fire" | "smoke" | "dust" | "sparks",
    pos: Vec3,
    intensity: number,
    dt: number
  ): void {
    const rate = type === "sparks" ? 18 : type === "fire" ? 14 : 7;
    if (Math.random() > rate * intensity * dt) return;
    if (type === "fire") {
      this.spawn({
        pos: [pos[0] + (Math.random() - 0.5) * 0.35, pos[1] + 0.1, pos[2] + (Math.random() - 0.5) * 0.35],
        vel: [(Math.random() - 0.5) * 0.6, 1.8 + Math.random() * 1.6, (Math.random() - 0.5) * 0.6],
        life: 0.55 + Math.random() * 0.35,
        sizeStart: 0.9 * intensity,
        sizeEnd: 0.15,
        colorStart: "#fde047",
        colorEnd: "#dc2626",
        gravity: 1.5,
        additive: true,
      });
    } else if (type === "smoke") {
      this.spawn({
        pos: [pos[0] + (Math.random() - 0.5) * 0.4, pos[1] + 0.2, pos[2] + (Math.random() - 0.5) * 0.4],
        vel: [0.6 + (Math.random() - 0.5) * 0.5, 1.4 + Math.random() * 1.2, (Math.random() - 0.5) * 0.4],
        life: 2.2 + Math.random() * 1.4,
        sizeStart: 0.9 * intensity,
        sizeEnd: 3.8 * intensity,
        colorStart: "#57534e",
        colorEnd: "#292524",
        gravity: 0.25,
      });
    } else if (type === "dust") {
      this.triggerDust(pos, intensity * 0.6, 1);
    } else {
      this.triggerSparks(pos, intensity * 0.55, 1);
    }
  }

  update(dt: number, cameraPos: THREE.Vector3, windSpeed = 4): number {
    const step = Math.min(dt, 0.05);
    let activeCount = 0;

    // Flash decay
    if (this.flashTimer > 0) {
      this.flashTimer -= step;
      this.flashLight.intensity = Math.max(0, (this.flashTimer / 0.45) * 60);
      if (this.flashTimer <= 0) this.flashLight.position.set(0, -100, 0);
    }

    // Shockwaves
    for (let i = this.shockwaves.length - 1; i >= 0; i--) {
      const sw = this.shockwaves[i];
      sw.age += step;
      const t = sw.age / sw.life;
      if (t >= 1) {
        this.group.remove(sw.mesh);
        sw.mesh.geometry.dispose();
        (sw.mesh.material as THREE.Material).dispose();
        this.shockwaves.splice(i, 1);
        continue;
      }
      const ease = 1 - Math.pow(1 - t, 3);
      sw.mesh.scale.setScalar(1 + ease * sw.maxScale);
      (sw.mesh.material as THREE.MeshBasicMaterial).opacity = (1 - t) * 0.85;
    }

    // Particles
    const tmpColor = new THREE.Color();
    for (const p of this.pool) {
      if (!p.active) continue;
      p.age += step;
      if (p.age >= p.life) {
        p.active = false;
        p.sprite.visible = false;
        continue;
      }
      activeCount++;
      const t = p.age / p.life;
      p.vel.y += p.gravity * step;
      p.vel.multiplyScalar(p.drag);
      p.pos.addScaledVector(p.vel, step);
      if (p.pos.y < 0.05 && p.gravity < 0) {
        p.pos.y = 0.05;
        p.vel.y *= -0.35;
      }
      p.sprite.position.copy(p.pos);
      const sz = p.sizeStart + (p.sizeEnd - p.sizeStart) * t;
      p.sprite.scale.setScalar(sz);
      const mat = p.sprite.material as THREE.SpriteMaterial;
      tmpColor.copy(p.colorStart).lerp(p.colorEnd, t);
      mat.color.copy(tmpColor);
      const fade = t < 0.15 ? t / 0.15 : 1 - (t - 0.15) / 0.85;
      mat.opacity = Math.max(0, fade * (p.additive ? 0.92 : 0.62));
    }

    // Weather
    if (this.weatherPoints.visible) {
      const pos = this.weatherGeo.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < this.weatherCount; i++) {
        let x = pos.getX(i);
        let y = pos.getY(i);
        let z = pos.getZ(i);
        if (this.weatherType === "rain") {
          y -= 26 * step;
          x += windSpeed * 0.35 * step;
        } else if (this.weatherType === "snow") {
          y -= 2.4 * step;
          x += Math.sin(y * 0.6 + i) * 0.8 * step + windSpeed * 0.15 * step;
        } else {
          // dust_storm
          x += (windSpeed * 1.4 + 3) * step;
          y += Math.sin(x * 0.2 + i) * 0.4 * step;
        }
        if (y < 0) y = 22;
        if (y > 24) y = 0.5;
        if (x - cameraPos.x > 30) x -= 60;
        if (x - cameraPos.x < -30) x += 60;
        if (z - cameraPos.z > 30) z -= 60;
        if (z - cameraPos.z < -30) z += 60;
        pos.setXYZ(i, x, y, z);
      }
      pos.needsUpdate = true;
    }

    return activeCount;
  }

  dispose(): void {
    for (const p of this.pool) {
      (p.sprite.material as THREE.Material).dispose();
    }
    this.smokeTex.dispose();
    this.glowTex.dispose();
    this.weatherGeo.dispose();
    this.weatherMat.dispose();
  }
}
