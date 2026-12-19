import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { TransformControls } from "three/examples/jsm/controls/TransformControls.js";
import { GLTFLoader, type GLTF } from "three/examples/jsm/loaders/GLTFLoader.js";
import { DRACOLoader } from "three/examples/jsm/loaders/DRACOLoader.js";
import { Sky } from "three/examples/jsm/objects/Sky.js";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import * as SkeletonUtils from "three/examples/jsm/utils/SkeletonUtils.js";

import { UfuqEventBus } from "./eventBus";
import { UfuqAudioEngine } from "./audioEngine";
import { UfuqVfxEngine } from "./vfxEngine";
import { UfuqPhysicsEngine } from "./physicsEngine";
import { buildTerrain, sampleTerrainHeight, type BuiltTerrain } from "./terrainBuilder";
import { UfuqGlobeView } from "./globeView";
import {
  applyAnimeLook,
  createAnimeLightRig,
  createPetalField,
  DEFAULT_ANIME_LOOK,
  disposeAnimeLook,
  updateAnimeFace,
  type AnimeLightRig,
  type AnimeLookConfig,
  type AnimeLookHandle,
  type AnimePalette,
  type PetalField,
} from "./animeLook";
import { DEFAULT_POST_FX, UfuqPostFx, type PostFxConfig } from "./postFx";
import type {
  BiomeType,
  CameraShot,
  EngineTelemetry,
  EnvironmentConfig,
  GeoRegionRecord,
  GizmoMode,
  QualityTier,
  RuntimeEntityInfo,
  SceneEntity,
  SceneRenderConfig,
  TimelineKeyframe,
  ToneMappingMode,
  UfuqSceneDocument,
  Vec3,
  ViewMode,
} from "./types";

interface LoadedEntityRuntime {
  config: SceneEntity;
  root: THREE.Group;
  model: THREE.Object3D;
  mixer: THREE.AnimationMixer | null;
  clips: Map<string, THREE.AnimationClip>;
  actions: Map<string, THREE.AnimationAction>;
  currentClip: string | null;
  morphMeshes: THREE.Mesh[];
  morphNames: string[];
  skeletonHelper: THREE.SkeletonHelper | null;
  jointNodes: Map<string, THREE.Object3D>;
  jointBaseEuler: Map<string, THREE.Euler>;
  jointSpinAngle: Map<string, number>;
  halfExtents: Vec3;
  boneCount: number;
  triangleCount: number;
  nodeNames: string[];
  footstepPhase: number;
  selectionBox: THREE.BoxHelper;
  /** Cel-shading handle (toon materials, ink hulls, painted zones) for this instance. */
  anime: AnimeLookHandle | null;
  /** Root bone used for root-motion extraction (hip / pelvis / first skin joint). */
  rootBone: THREE.Object3D | null;
  /** Root bone position in `root` space at bind time — the reference for inPlace mode. */
  bindRootLocal: Vec3 | null;
  /** The normalisation offset applied to `model`, so we can add the correction to it. */
  modelBasePos: Vec3;
}

function easeValue(t: number, mode: TimelineKeyframe["easing"]): number {
  const c = Math.max(0, Math.min(1, t));
  if (mode === "smooth") return c * c * (3 - 2 * c);
  if (mode === "easeIn") return c * c * c;
  if (mode === "easeOut") return 1 - Math.pow(1 - c, 3);
  return c;
}

function lerpVec3(a: Vec3, b: Vec3, t: number): Vec3 {
  return [
    a[0] + (b[0] - a[0]) * t,
    a[1] + (b[1] - a[1]) * t,
    a[2] + (b[2] - a[2]) * t,
  ];
}

export class UfuqEngine {
  public readonly bus = new UfuqEventBus();
  public readonly audio = new UfuqAudioEngine();
  public readonly vfx = new UfuqVfxEngine();
  public readonly physics: UfuqPhysicsEngine;
  public readonly globe = new UfuqGlobeView();

  private container: HTMLElement;
  private renderer: THREE.WebGLRenderer | null = null;
  private scene = new THREE.Scene();
  private camera: THREE.PerspectiveCamera;
  private controls: OrbitControls | null = null;
  private transformControls: TransformControls | null = null;
  private pmrem: THREE.PMREMGenerator | null = null;
  private envRenderTarget: THREE.WebGLRenderTarget | null = null;

  private sky: Sky;
  private sunLight: THREE.DirectionalLight;
  private hemiLight: THREE.HemisphereLight;
  private rimLight: THREE.DirectionalLight;
  private gridHelper: THREE.GridHelper;
  private terrain: BuiltTerrain | null = null;
  private currentBiome: BiomeType | null = null;

  private gltfLoader: GLTFLoader;
  private dracoLoader: DRACOLoader;
  private gltfCache = new Map<string, Promise<GLTF>>();

  // Cinematic style layer (anime cel look + post chain)
  private postFx: UfuqPostFx | null = null;
  private renderConfig: SceneRenderConfig | null = null;
  private petalField: PetalField | null = null;
  private animeLights: AnimeLightRig | null = null;
  private petalSignature: string | null = null;

  private entities = new Map<string, LoadedEntityRuntime>();
  private loadingIds = new Set<string>();
  private sceneDoc: UfuqSceneDocument | null = null;
  private selectedEntityId: string | null = null;
  private gizmoMode: GizmoMode = "select";
  private viewMode: ViewMode = "scene";
  private quality: QualityTier = "medium";

  // Timeline & playback state
  private isPlaying = false;
  private currentTime = 0;
  private firedEvents = new Set<string>();
  private activeCutId: string | null = null;
  private freeCamera = false;

  // Smooth camera transition & shake
  /** Active camera lock on an actor: the authored framing rides along with the entity. */
  private follow: { entityId: string; anchor: THREE.Vector3; applied: THREE.Vector3 } | null = null;

  private camGoalPos: THREE.Vector3 | null = null;
  private camGoalTarget: THREE.Vector3 | null = null;
  private camGoalFov: number | null = null;
  private camLerpSpeed = 5;
  private shakeAmp = 0;
  private shakeTimer = 0;

  // Saved scene camera when switching to globe
  private savedSceneCam: { pos: THREE.Vector3; target: THREE.Vector3; fov: number } | null = null;

  // Loop & telemetry
  private rafId = 0;
  private lastNow = 0;
  private fpsAccum = 0;
  private fpsFrames = 0;
  private lastTelemetryAt = 0;
  private lastTickEmitAt = 0;
  private disposed = false;
  private webglSupported = true;

  // Pointer picking
  private raycaster = new THREE.Raycaster();
  private pointerDownPos = { x: 0, y: 0 };

  // Video recording
  private mediaRecorder: MediaRecorder | null = null;
  private recordedChunks: Blob[] = [];
  private recordStartAt = 0;

  private resizeObserver: ResizeObserver | null = null;

  constructor(container: HTMLElement) {
    this.container = container;
    this.physics = new UfuqPhysicsEngine(this.bus);

    const w = Math.max(320, container.clientWidth);
    const h = Math.max(240, container.clientHeight);
    this.camera = new THREE.PerspectiveCamera(44, w / h, 0.1, 600);
    this.camera.position.set(1.4, 3.4, 11.8);

    // Initialize WebGLRenderer safely
    try {
      this.renderer = new THREE.WebGLRenderer({
        antialias: true,
        powerPreference: "high-performance",
        preserveDrawingBuffer: true,
        alpha: false,
      });
      this.renderer.setSize(w, h);
      this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
      this.renderer.outputColorSpace = THREE.SRGBColorSpace;
      this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
      this.renderer.toneMappingExposure = 1.08;
      this.renderer.shadowMap.enabled = true;
      this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
      this.renderer.domElement.style.display = "block";
      this.renderer.domElement.style.width = "100%";
      this.renderer.domElement.style.height = "100%";
      this.renderer.domElement.style.touchAction = "none";
      container.appendChild(this.renderer.domElement);
    } catch (err) {
      console.warn("UFUQ WebGL initialization failed:", err);
      this.webglSupported = false;
    }

    // Loaders (local Draco WASM decoder!)
    this.dracoLoader = new DRACOLoader();
    this.dracoLoader.setDecoderPath("/draco/");
    this.gltfLoader = new GLTFLoader();
    this.gltfLoader.setDRACOLoader(this.dracoLoader);

    // PBR Environment IBL
    if (this.renderer) {
      this.pmrem = new THREE.PMREMGenerator(this.renderer);
      const roomEnv = new RoomEnvironment();
      this.envRenderTarget = this.pmrem.fromScene(roomEnv, 0.04);
      this.scene.environment = this.envRenderTarget.texture;
      roomEnv.dispose();
    }

    // Atmospheric Sky shader
    this.sky = new Sky();
    this.sky.scale.setScalar(450);
    this.scene.add(this.sky);

    // Lighting rig
    this.sunLight = new THREE.DirectionalLight("#fff0d6", 3.0);
    this.sunLight.castShadow = true;
    this.sunLight.shadow.mapSize.set(1024, 1024);
    this.sunLight.shadow.camera.near = 1;
    this.sunLight.shadow.camera.far = 110;
    const d = 24;
    this.sunLight.shadow.camera.left = -d;
    this.sunLight.shadow.camera.right = d;
    this.sunLight.shadow.camera.top = d;
    this.sunLight.shadow.camera.bottom = -d;
    this.sunLight.shadow.bias = -0.0005;
    this.scene.add(this.sunLight);

    this.hemiLight = new THREE.HemisphereLight("#b9d8f5", "#6e4e35", 0.72);
    this.scene.add(this.hemiLight);

    this.rimLight = new THREE.DirectionalLight("#7dd3fc", 0.65);
    this.rimLight.position.set(-14, 8, -16);
    this.scene.add(this.rimLight);

    // Optional studio grid
    this.gridHelper = new THREE.GridHelper(40, 40, "#f59e0b", "#334155");
    (this.gridHelper.material as THREE.Material).transparent = true;
    (this.gridHelper.material as THREE.Material).opacity = 0.25;
    this.gridHelper.position.y = 0.02;
    this.gridHelper.visible = false;
    this.scene.add(this.gridHelper);

    // Attach subsystems
    this.scene.add(this.vfx.group);
    this.scene.add(this.physics.debrisGroup);

    // Controls (touch-first!)
    if (this.renderer) {
      this.controls = new OrbitControls(this.camera, this.renderer.domElement);
      this.controls.enableDamping = true;
      this.controls.dampingFactor = 0.07;
      this.controls.maxPolarAngle = Math.PI * 0.492;
      this.controls.minDistance = 1.2;
      this.controls.maxDistance = 95;
      this.controls.target.set(-0.3, 1.2, -0.4);
      this.controls.addEventListener("start", () => {
        // Cancel automatic camera glide when user orbits manually
        this.camGoalPos = null;
        this.camGoalTarget = null;
        this.follow = null; // a hand-held operator outranks the actor lock
        if (this.viewMode === "scene") {
          this.freeCamera = true;
        }
      });

      this.transformControls = new TransformControls(
        this.camera,
        this.renderer.domElement
      );
      this.transformControls.setSize(0.85);
      this.transformControls.addEventListener("dragging-changed", (ev) => {
        if (this.controls) {
          this.controls.enabled = !(ev.value as boolean);
        }
        if (!(ev.value as boolean) && this.selectedEntityId) {
          this.emitEntityTransform(this.selectedEntityId);
        }
      });
      this.transformControls.addEventListener("objectChange", () => {
        if (this.selectedEntityId) {
          const rt = this.entities.get(this.selectedEntityId);
          if (rt) {
            rt.selectionBox.update();
          }
        }
      });
      this.scene.add(this.transformControls.getHelper());

      this.renderer.domElement.addEventListener("pointerdown", this.onPointerDown);
      this.renderer.domElement.addEventListener("pointerup", this.onPointerUp);
    }

    // Wire Unified Event Bus reactions
    this.bus.on("physics:collision", (ev) => {
      const pos = ev.position ?? [0, 0.2, 0];
      const intensity = ev.intensity ?? 0.5;
      this.audio.playImpact(pos, intensity * 12);
      this.vfx.triggerDust(pos, intensity * 0.55, 3);
      if (intensity > 0.65) {
        this.vfx.triggerSparks(pos, intensity * 0.5, 5);
      }
    });

    this.bus.on("vfx:explosion", (ev) => {
      const pos = ev.position ?? [0, 0.4, -4];
      const intensity = ev.intensity ?? 1.2;
      this.vfx.triggerExplosion(pos, intensity);
      this.audio.playExplosion(pos, intensity);
      this.physics.applyRadialExplosion(pos, 15 * intensity, 28 * intensity);
      this.triggerCameraShake(0.65 * intensity, 0.75);
    });

    this.bus.on("vfx:sparks", (ev) => {
      this.vfx.triggerSparks(ev.position ?? [0, 1, 0], ev.intensity ?? 1);
    });

    this.bus.on("vfx:dust", (ev) => {
      this.vfx.triggerDust(ev.position ?? [0, 0.2, 0], ev.intensity ?? 1, 12);
    });

    this.bus.on("camera:shake", (ev) => {
      this.triggerCameraShake(
        ev.intensity ?? 0.6,
        (ev.data?.duration as number) ?? 0.6
      );
    });

    // Resize handling
    this.resizeObserver = new ResizeObserver(() => this.handleResize());
    this.resizeObserver.observe(container);

    // Choose smart initial quality for mobile screens
    if (window.innerWidth < 640) {
      this.setQuality("medium");
    } else {
      this.setQuality("cinematic");
    }

    // Start loop
    this.lastNow = performance.now();
    this.loop(this.lastNow);
  }

  private handleResize(): void {
    if (!this.renderer || this.disposed) return;
    const w = Math.max(200, this.container.clientWidth);
    const h = Math.max(200, this.container.clientHeight);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
    this.postFx?.resize(w, h, this.renderer.getPixelRatio());
  }

  private onPointerDown = (e: PointerEvent): void => {
    this.pointerDownPos = { x: e.clientX, y: e.clientY };
    // Unlock audio smoothly on first user gesture
    this.audio.unlock();
  };

  private onPointerUp = (e: PointerEvent): void => {
    if (!this.renderer) return;
    const dx = e.clientX - this.pointerDownPos.x;
    const dy = e.clientY - this.pointerDownPos.y;
    if (Math.hypot(dx, dy) > 7) return; // was an orbit drag, not a tap

    const rect = this.renderer.domElement.getBoundingClientRect();
    const ndc = new THREE.Vector2(
      ((e.clientX - rect.left) / rect.width) * 2 - 1,
      -((e.clientY - rect.top) / rect.height) * 2 + 1
    );
    this.raycaster.setFromCamera(ndc, this.camera);

    if (this.viewMode === "globe") {
      const region = this.globe.pickRegion(this.raycaster);
      if (region) {
        this.flyToGlobeLatLon(region.latitude, region.longitude);
        this.bus.emit({
          type: "globe:select",
          time: this.currentTime,
          targetId: region.id,
          data: { region },
        });
      }
      return;
    }

    const roots = [...this.entities.values()]
      .filter((rt) => rt.config.visible)
      .map((rt) => rt.root);
    const hits = this.raycaster.intersectObjects(roots, true);
    if (hits.length > 0) {
      let obj: THREE.Object3D | null = hits[0].object;
      while (obj && !obj.userData?.entityId) obj = obj.parent;
      const id = obj?.userData?.entityId as string | undefined;
      if (id) {
        this.selectEntity(id);
        this.bus.emit({ type: "entity:selected", time: this.currentTime, targetId: id });
        return;
      }
    }
    this.selectEntity(null);
    this.bus.emit({ type: "entity:selected", time: this.currentTime, targetId: undefined });
  };

  private emitEntityTransform(id: string): void {
    const rt = this.entities.get(id);
    if (!rt) return;
    const p = rt.root.position;
    const r = rt.root.rotation;
    const s = rt.root.scale;
    const pos: Vec3 = [
      Number(p.x.toFixed(2)),
      Number(p.y.toFixed(2)),
      Number(p.z.toFixed(2)),
    ];
    const rot: Vec3 = [
      Number(THREE.MathUtils.radToDeg(r.x).toFixed(1)),
      Number(THREE.MathUtils.radToDeg(r.y).toFixed(1)),
      Number(THREE.MathUtils.radToDeg(r.z).toFixed(1)),
    ];
    const scl: Vec3 = [
      Number(s.x.toFixed(2)),
      Number(s.y.toFixed(2)),
      Number(s.z.toFixed(2)),
    ];
    rt.config.position = pos;
    rt.config.rotation = rot;
    rt.config.scale = scl;
    this.physics.syncKinematic(id, pos, rot, rt.halfExtents[1]);
    this.bus.emit({
      type: "entity:transformed",
      time: this.currentTime,
      targetId: id,
      data: { position: pos, rotation: rot, scale: scl },
    });
  }

  public setQuality(tier: QualityTier): void {
    this.quality = tier;
    if (!this.renderer) return;
    const dpr = window.devicePixelRatio || 1;
    if (tier === "low") {
      this.renderer.setPixelRatio(Math.min(dpr, 1));
      this.renderer.shadowMap.enabled = false;
      this.sunLight.castShadow = false;
    } else if (tier === "medium") {
      this.renderer.setPixelRatio(Math.min(dpr, 1.5));
      this.renderer.shadowMap.enabled = true;
      this.sunLight.castShadow = true;
      this.sunLight.shadow.mapSize.set(1024, 1024);
    } else {
      this.renderer.setPixelRatio(Math.min(dpr, 2));
      this.renderer.shadowMap.enabled = true;
      this.sunLight.castShadow = true;
      this.sunLight.shadow.mapSize.set(2048, 2048);
    }
    this.sunLight.shadow.map?.dispose();
    this.sunLight.shadow.map = null;
  }

  public loadScene(doc: UfuqSceneDocument): void {
    this.sceneDoc = doc;
    // Style layer first: entities spawned below must read the render mode at clone time.
    this.applyRenderConfig(doc.render ?? null);
    this.applyEnvironment(doc.environment);
    this.physics.setGravity(doc.physics.gravityY);
    this.audio.applyConfig(doc.audio);
    this.audio.updateAtmosphere(doc.environment.biome, doc.environment.weather);

    // Sync entities (remove deleted, load new, update existing)
    const nextIds = new Set(doc.entities.map((e) => e.id));
    for (const id of [...this.entities.keys()]) {
      if (!nextIds.has(id)) {
        this.removeEntityRuntime(id);
      }
    }
    for (const ent of doc.entities) {
      if (this.entities.has(ent.id)) {
        this.updateEntity(ent);
      } else if (!this.loadingIds.has(ent.id)) {
        void this.spawnEntity(ent);
      }
    }

    // Apply active camera on initial load
    const activeCam =
      doc.cameras.find((c) => c.id === doc.activeCameraId) ?? doc.cameras[0];
    if (activeCam && this.viewMode === "scene") {
      this.applyCameraShot(activeCam, true);
    }
  }

  public applyEnvironment(env: EnvironmentConfig): void {
    if (this.sceneDoc) this.sceneDoc.environment = env;

    if (this.currentBiome !== env.biome) {
      if (this.terrain) {
        this.scene.remove(this.terrain.group);
        this.terrain.dispose();
      }
      this.terrain = buildTerrain(env.biome, this.quality === "low");
      this.scene.add(this.terrain.group);
      this.currentBiome = env.biome;
    }

    // Sky atmospheric scattering
    const uniforms = this.sky.material.uniforms;
    const isNight = env.timePreset === "night" || env.sunElevation < 3;
    uniforms["turbidity"].value = env.biome === "desert" ? 9 : 4.5;
    uniforms["rayleigh"].value = isNight ? 0.3 : env.timePreset === "golden" ? 2.6 : 1.6;
    uniforms["mieCoefficient"].value = env.biome === "desert" ? 0.012 : 0.005;
    uniforms["mieDirectionalG"].value = 0.82;

    const phi = THREE.MathUtils.degToRad(90 - Math.max(1, env.sunElevation));
    const theta = THREE.MathUtils.degToRad(env.sunAzimuth);
    const sunVec = new THREE.Vector3().setFromSphericalCoords(1, phi, theta);
    uniforms["sunPosition"].value.copy(sunVec);

    this.sunLight.position.copy(sunVec).multiplyScalar(42);
    this.sunLight.intensity = isNight ? 0.45 : env.sunIntensity;
    if (env.timePreset === "golden" || env.timePreset === "dawn") {
      this.sunLight.color.set("#ffd2a1");
    } else if (env.timePreset === "twilight" || isNight) {
      this.sunLight.color.set("#9ec5ff");
    } else {
      this.sunLight.color.set("#fff8ec");
    }

    this.hemiLight.intensity = env.ambientIntensity;
    this.scene.fog = new THREE.FogExp2(env.fogColor, env.fogDensity);
    this.gridHelper.visible = env.showGrid;
    if (this.renderer) {
      this.renderer.toneMappingExposure = env.exposure;
    }

    this.vfx.setWeather(env.weather, env.weatherIntensity);
    this.audio.updateAtmosphere(env.biome, env.weather);
  }

  private fetchGltf(url: string): Promise<GLTF> {
    let p = this.gltfCache.get(url);
    if (!p) {
      p = new Promise<GLTF>((resolve, reject) => {
        this.gltfLoader.load(
          url,
          resolve,
          undefined,
          (err) => {
            // Do NOT leave a rejected promise in the cache: one transient failure
            // (dev-server reload, 404 during an upload, abort on unmount) would
            // poison this model URL for the whole session and every retry would
            // resolve to the same error without ever hitting the network again.
            this.gltfCache.delete(url);
            reject(err);
          }
        );
      });
      this.gltfCache.set(url, p);
    }
    return p;
  }

  public async spawnEntity(ent: SceneEntity): Promise<void> {
    this.loadingIds.add(ent.id);
    try {
      const gltf = await this.fetchGltf(ent.modelUrl);
      if (this.disposed) return;

      // Clone with SkeletonUtils so rigged characters animate independently
      const cloned = SkeletonUtils.clone(gltf.scene);
      cloned.updateMatrixWorld(true);

      // Compute raw bounding box to normalize scale & ground pivot
      const rawBox = new THREE.Box3().setFromObject(cloned);
      const rawSize = new THREE.Vector3();
      rawBox.getSize(rawSize);
      const maxDim = Math.max(rawSize.x, rawSize.y, rawSize.z, 0.001);
      const normScale = ent.targetSizeM / maxDim;
      cloned.scale.multiplyScalar(normScale);
      cloned.updateMatrixWorld(true);

      // Recompute after scaling and seat feet/wheels cleanly on y = 0
      const scaledBox = new THREE.Box3().setFromObject(cloned);
      const scaledCenter = new THREE.Vector3();
      const scaledSize = new THREE.Vector3();
      scaledBox.getCenter(scaledCenter);
      scaledBox.getSize(scaledSize);
      cloned.position.set(-scaledCenter.x, -scaledBox.min.y, -scaledCenter.z);

      const root = new THREE.Group();
      root.name = `Entity_${ent.name}`;
      root.userData = { entityId: ent.id };
      root.rotation.order = "YXZ";
      root.add(cloned);

      // Shadows, PBR polish, morph targets, bones, node index
      const morphMeshes: THREE.Mesh[] = [];
      const morphSet = new Set<string>();
      const nodeNames: string[] = [];
      const jointNodes = new Map<string, THREE.Object3D>();
      const jointBaseEuler = new Map<string, THREE.Euler>();
      let boneCount = 0;
      let triangleCount = 0;
      let firstBone: THREE.Object3D | null = null;

      cloned.traverse((obj) => {
        if (obj.name) nodeNames.push(obj.name);
        if ((obj as THREE.Bone).isBone) {
          boneCount++;
          if (!firstBone) firstBone = obj;
        }
        if ((obj as THREE.Mesh).isMesh) {
          const mesh = obj as THREE.Mesh;
          mesh.castShadow = true;
          mesh.receiveShadow = true;
          const geom = mesh.geometry;
          if (geom.index) {
            triangleCount += Math.floor(geom.index.count / 3);
          } else if (geom.attributes.position) {
            triangleCount += Math.floor(geom.attributes.position.count / 3);
          }
          if (mesh.morphTargetDictionary && mesh.morphTargetInfluences) {
            morphMeshes.push(mesh);
            for (const key of Object.keys(mesh.morphTargetDictionary)) {
              morphSet.add(key);
            }
          }
          // Clone material so per-entity overrides never bleed across instances
          if (Array.isArray(mesh.material)) {
            mesh.material = mesh.material.map((m) => m.clone());
          } else if (mesh.material) {
            mesh.material = mesh.material.clone();
          }
          // Enhance automotive glass with fast glossy reflections (mobile-friendly, no extra pass)
          if (/^glass$/i.test(mesh.name)) {
            mesh.material = new THREE.MeshPhysicalMaterial({
              color: "#1a2b3c",
              metalness: 0.85,
              roughness: 0.06,
              transparent: true,
              opacity: 0.52,
              clearcoat: 1,
              clearcoatRoughness: 0.04,
              envMapIntensity: 1.8,
            });
          }
        }
      });

      // ── Cel-shading pass ───────────────────────────────────────────────────
      // Runs after materials are cloned (so overrides stay per-instance) and after the
      // bounding-box normalisation (so ink hulls never inflate the fit), but before the
      // runtime is registered. Texture-less imports like the Prisma3D hero depend on
      // this: without it they render as an unlit grey mannequin.
      const animeCfg = this.resolveAnimeConfig(ent);
      const animeHandle = animeCfg.enabled ? applyAnimeLook(cloned, animeCfg) : null;
      (cloned.userData as { animeSignature?: string }).animeSignature = animeCfg.enabled
        ? `on:${animeCfg.celBands}:${animeCfg.outline}:${animeCfg.outlineWidth}:${animeCfg.zonePaint}:${animeCfg.eyes}:${JSON.stringify(animeCfg.palette)}`
        : "off";

      // Bind mechanical joint nodes
      for (const j of ent.joints) {
        const node = cloned.getObjectByName(j.nodeName);
        if (node) {
          jointNodes.set(j.nodeName, node);
          jointBaseEuler.set(j.nodeName, node.rotation.clone());
        }
      }

      // Animation mixer
      const clips = new Map<string, THREE.AnimationClip>();
      const actions = new Map<string, THREE.AnimationAction>();
      let mixer: THREE.AnimationMixer | null = null;
      if (gltf.animations && gltf.animations.length > 0) {
        mixer = new THREE.AnimationMixer(cloned);
        for (const clip of gltf.animations) {
          const name = clip.name || `Clip_${clips.size + 1}`;
          clips.set(name, clip);
          actions.set(name, mixer.clipAction(clip));
        }
      }

      // ── Root-motion reference ────────────────────────────────────────────────
      // Captured in `root` space, so entity rotation/scale can never corrupt it. The
      // Prisma3D hero carries ≈17 m of authored forward travel inside its clip; a director
      // who wants to place the actor with timeline keyframes needs that delta stripped.
      let rootBone: THREE.Object3D | null = null;
      for (const candidate of nodeNames) {
        if (/^(mixamorig[:_]?hips?|hip|pelvis|cog|root)$|hips$/i.test(candidate)) {
          rootBone = cloned.getObjectByName(candidate) ?? null;
          if (rootBone) break;
        }
      }
      let bindRootLocal: Vec3 | null = null;
      rootBone ??= firstBone;
      if (rootBone) {
        cloned.updateMatrixWorld(true);
        root.updateMatrixWorld(true);
        const local = root.worldToLocal(rootBone.getWorldPosition(new THREE.Vector3()));
        bindRootLocal = [local.x, local.y, local.z];
      }

      // Skeleton helper (optional toggle)
      let skeletonHelper: THREE.SkeletonHelper | null = null;
      if (boneCount > 0) {
        skeletonHelper = new THREE.SkeletonHelper(cloned);
        skeletonHelper.visible = ent.animation.showSkeleton;
        this.scene.add(skeletonHelper);
      }

      // Selection highlight box
      const selectionBox = new THREE.BoxHelper(cloned, "#f59e0b");
      selectionBox.visible = this.selectedEntityId === ent.id;
      this.scene.add(selectionBox);

      const halfExtents: Vec3 = [
        Math.max(0.2, scaledSize.x * 0.45),
        Math.max(0.2, scaledSize.y * 0.5),
        Math.max(0.2, scaledSize.z * 0.45),
      ];

      const rt: LoadedEntityRuntime = {
        config: structuredClone(ent),
        root,
        model: cloned,
        mixer,
        clips,
        actions,
        currentClip: null,
        morphMeshes,
        morphNames: [...morphSet],
        skeletonHelper,
        jointNodes,
        jointBaseEuler,
        jointSpinAngle: new Map(),
        halfExtents,
        boneCount,
        triangleCount,
        nodeNames,
        footstepPhase: 0,
        selectionBox,
        anime: animeHandle,
        rootBone,
        bindRootLocal,
        modelBasePos: [cloned.position.x, cloned.position.y, cloned.position.z],
      };

      this.entities.set(ent.id, rt);
      this.scene.add(root);
      this.applyEntityTransform(rt, ent);
      this.applyEntityMaterial(rt, ent);
      this.applyEntityAnimation(rt, ent);
      this.applyEntityMorphs(rt, ent.animation.morphTargets);
      this.physics.upsertEntityBody(
        ent.id,
        ent.physics,
        ent.position,
        ent.rotation,
        halfExtents
      );

      if (this.selectedEntityId === ent.id) {
        this.attachGizmo(rt);
      }

      this.bus.emit({
        type: "entity:loaded",
        time: this.currentTime,
        targetId: ent.id,
        data: {
          info: this.getRuntimeEntityInfo(ent.id),
        },
      });
    } catch (err) {
      console.error(`Failed to load GLB for ${ent.name} (${ent.modelUrl}):`, err);
    } finally {
      this.loadingIds.delete(ent.id);
    }
  }

  public updateEntity(ent: SceneEntity): void {
    const rt = this.entities.get(ent.id);
    if (!rt) return;
    const prevPhysics = rt.config.physics;
    const prevMat = rt.config.materialOverride;
    rt.config = structuredClone(ent);

    rt.root.visible = ent.visible;
    this.applyEntityTransform(rt, ent);
    this.applyEntityAnimation(rt, ent);
    this.applyEntityMorphs(rt, ent.animation.morphTargets);
    if (rt.skeletonHelper) {
      rt.skeletonHelper.visible = ent.visible && ent.animation.showSkeleton;
    }

    // Bind any newly added joints
    for (const j of ent.joints) {
      if (!rt.jointNodes.has(j.nodeName)) {
        const node = rt.model.getObjectByName(j.nodeName);
        if (node) {
          rt.jointNodes.set(j.nodeName, node);
          rt.jointBaseEuler.set(j.nodeName, node.rotation.clone());
        }
      }
    }

    if (JSON.stringify(prevMat) !== JSON.stringify(ent.materialOverride)) {
      this.applyEntityMaterial(rt, ent);
      // palette / style / outline live in materialOverride too
      this.restyleEntity(rt);
    }

    if (
      prevPhysics.type !== ent.physics.type ||
      prevPhysics.mass !== ent.physics.mass ||
      prevPhysics.shape !== ent.physics.shape
    ) {
      this.physics.upsertEntityBody(
        ent.id,
        ent.physics,
        ent.position,
        ent.rotation,
        rt.halfExtents
      );
    } else {
      this.physics.syncKinematic(
        ent.id,
        ent.position,
        ent.rotation,
        rt.halfExtents[1]
      );
    }
    rt.selectionBox.update();
  }

  private applyEntityTransform(rt: LoadedEntityRuntime, ent: SceneEntity): void {
    const y =
      ent.groundSnap && this.currentBiome
        ? Math.max(ent.position[1], sampleTerrainHeight(ent.position[0], ent.position[2], this.currentBiome))
        : ent.position[1];
    rt.root.position.set(ent.position[0], y, ent.position[2]);
    rt.root.rotation.set(
      THREE.MathUtils.degToRad(ent.rotation[0]),
      THREE.MathUtils.degToRad(ent.rotation[1]),
      THREE.MathUtils.degToRad(ent.rotation[2])
    );
    rt.root.scale.set(ent.scale[0], ent.scale[1], ent.scale[2]);
    rt.root.visible = ent.visible;
    rt.selectionBox.update();
  }

  /**
   * Decide the cel-look settings for one entity: the scene sets the house style, a per-entity
   * `materialOverride.style` wins (so a robot can stay PBR inside an anime scene).
   */
  private resolveAnimeConfig(ent: SceneEntity): AnimeLookConfig {
    const sceneAnime = this.renderConfig?.anime ?? DEFAULT_ANIME_LOOK;
    const sceneMode = this.renderConfig?.mode ?? "pbr";
    const ov = ent.materialOverride;
    const enabled = ov?.style
      ? ov.style === "anime"
      : sceneMode === "anime" && sceneAnime.enabled;
    const palette: AnimePalette = { ...sceneAnime.palette, ...(ov?.palette ?? {}) };
    return {
      ...sceneAnime,
      enabled,
      palette,
      outlineWidth: ov?.outlineWidth ?? sceneAnime.outlineWidth,
    };
  }

  /** Build/tear down the whole cinematic style layer and refresh every live entity. */
  public applyRenderConfig(cfg: SceneRenderConfig | null): void {
    this.renderConfig = cfg ? structuredClone(cfg) : null;
    const mode = cfg?.mode ?? "pbr";

    // Tone mapping: ACES crushes the flat saturated cel palette, Neutral keeps it.
    if (this.renderer) {
      const map: Record<ToneMappingMode, THREE.ToneMapping> = {
        aces: THREE.ACESFilmicToneMapping,
        neutral: THREE.NeutralToneMapping,
        reinhard: THREE.ReinhardToneMapping,
        linear: THREE.LinearToneMapping,
        agx: THREE.AgXToneMapping,
      };
      this.renderer.toneMapping =
        map[cfg?.toneMapping ?? (mode === "anime" ? "neutral" : "aces")] ?? THREE.ACESFilmicToneMapping;
      this.renderer.toneMappingExposure = cfg?.exposure ?? this.sceneDoc?.environment.exposure ?? 1.05;
      if (mode === "anime" && !this.postFx) {
        this.postFx = new UfuqPostFx(this.renderer, this.scene, this.camera);
        this.postFx.resize(
          this.container.clientWidth || 640,
          this.container.clientHeight || 480,
          this.renderer.getPixelRatio()
        );
      }
    }
    this.postFx?.setConfig({
      ...DEFAULT_POST_FX,
      ...(cfg?.postFx ?? {}),
      enabled: mode === "anime" && (cfg?.postFx.enabled ?? true),
    });

    // Anime rim/fill rig. The key light stays the scene sun (one shadow map, not two).
    if (mode === "anime" && !this.animeLights) {
      this.animeLights = createAnimeLightRig();
      this.animeLights.key.visible = false;
      this.scene.add(this.animeLights.group);
    } else if (mode !== "anime" && this.animeLights) {
      this.scene.remove(this.animeLights.group);
      this.animeLights = null;
    }

    // Sakura / dust-mote atmosphere. The field bakes its count into the geometry, so any
    // edit to it has to rebuild — comparing only for existence left the sliders inert.
    const petals = cfg?.petals;
    if (mode === "anime" && petals?.enabled) {
      const signature = `${petals.count}:${petals.area}:${petals.height}:${petals.colorA}:${petals.colorB}`;
      if (!this.petalField || this.petalSignature !== signature) {
        if (this.petalField) {
          this.scene.remove(this.petalField.points);
          this.petalField.dispose();
        }
        this.petalField = createPetalField({
          count: petals.count,
          area: petals.area,
          height: petals.height,
          colorA: petals.colorA,
          colorB: petals.colorB,
        });
        this.scene.add(this.petalField.points);
        this.petalSignature = signature;
      }
    } else if (this.petalField) {
      this.scene.remove(this.petalField.points);
      this.petalField.dispose();
      this.petalField = null;
      this.petalSignature = null;
    }

    for (const rt of this.entities.values()) {
      this.restyleEntity(rt);
    }
  }

  /** Re-run the cel pass only when the effective settings actually changed. */
  private restyleEntity(rt: LoadedEntityRuntime): void {
    const cfg = this.resolveAnimeConfig(rt.config);
    const signature = cfg.enabled
      ? `on:${cfg.celBands}:${cfg.outline}:${cfg.outlineWidth}:${cfg.zonePaint}:${cfg.eyes}:${JSON.stringify(cfg.palette)}`
      : "off";
    const prev = (rt.model.userData as { animeSignature?: string }).animeSignature ?? null;
    if (prev === signature && Boolean(rt.anime) === cfg.enabled) return;

    if (rt.anime) {
      disposeAnimeLook(rt.model, rt.anime);
      rt.anime = null;
    }
    (rt.model.userData as { animeSignature?: string }).animeSignature = signature;
    rt.anime = applyAnimeLook(rt.model, cfg);
  }

  public getRenderConfig(): SceneRenderConfig | null {
    return this.renderConfig ? structuredClone(this.renderConfig) : null;
  }

  /** UI-facing patch entry point (Studio panels toggle style bits live). */
  public setRenderConfig(patch: Partial<SceneRenderConfig>): void {
    const base: SceneRenderConfig =
      this.renderConfig ?? {
        mode: "anime",
        anime: { ...DEFAULT_ANIME_LOOK },
        postFx: { ...DEFAULT_POST_FX },
        petals: {
          enabled: true,
          count: 620,
          area: 16,
          height: 9,
          colorA: "#ffc7dd",
          colorB: "#fff3f7",
        },
        toneMapping: "neutral",
        exposure: 1.05,
      };
    const next: SceneRenderConfig = {
      ...base,
      ...patch,
      anime: { ...base.anime, ...(patch.anime ?? {}), palette: { ...base.anime.palette, ...(patch.anime?.palette ?? {}) } },
      postFx: { ...base.postFx, ...(patch.postFx ?? {}) },
      petals: { ...base.petals, ...(patch.petals ?? {}) },
    };
    this.applyRenderConfig(next);
    if (this.sceneDoc) this.sceneDoc.render = next;
    this.bus.emit({ type: "scene:style", time: this.currentTime, data: { mode: next.mode } });
  }

  private applyEntityMaterial(rt: LoadedEntityRuntime, ent: SceneEntity): void {
    const ov = ent.materialOverride;
    if (!ov) return;
    rt.model.traverse((obj) => {
      if (!(obj as THREE.Mesh).isMesh) return;
      if (ov.targetNode && obj.name !== ov.targetNode && obj.parent?.name !== ov.targetNode) {
        return;
      }
      const mesh = obj as THREE.Mesh;
      const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      for (const m of mats) {
        const mat = m as THREE.MeshStandardMaterial | THREE.MeshToonMaterial;
        // After the cel pass a mesh carries MeshToonMaterial, which has no metalness/roughness.
        // Tint stays valid because it multiplies the painted vertex colours.
        const isSupported =
          (mat as THREE.MeshStandardMaterial).isMeshStandardMaterial ||
          (mat as THREE.MeshToonMaterial).isMeshToonMaterial;
        if (!isSupported) continue;
        // Ink hulls are deliberately excluded — they must stay the palette's line colour.
        if (obj.userData.isAnimeOutline) continue;
        if (ov.tintColor) mat.color.set(ov.tintColor);
        if (ov.metalness !== undefined && "metalness" in mat) {
          (mat as THREE.MeshStandardMaterial).metalness = ov.metalness;
        }
        if (ov.roughness !== undefined && "roughness" in mat) {
          (mat as THREE.MeshStandardMaterial).roughness = ov.roughness;
        }
        if (ov.emissiveIntensity !== undefined && mat.emissive) {
          mat.emissiveIntensity = ov.emissiveIntensity;
        }
        mat.needsUpdate = true;
      }
    });
  }

  private applyEntityAnimation(rt: LoadedEntityRuntime, ent: SceneEntity): void {
    if (!rt.mixer) return;
    rt.mixer.timeScale = ent.animation.playing ? ent.animation.speed : 0;
    const desired = ent.animation.activeClip;
    if (!desired) {
      if (rt.currentClip) {
        rt.actions.get(rt.currentClip)?.stop();
        rt.currentClip = null;
      }
      return;
    }
    if (desired === rt.currentClip) {
      const act = rt.actions.get(desired);
      if (act) {
        act.setLoop(
          ent.animation.loop ? THREE.LoopRepeat : THREE.LoopOnce,
          Infinity
        );
        act.clampWhenFinished = !ent.animation.loop;
      }
      return;
    }
    const nextAction = rt.actions.get(desired);
    if (!nextAction) return;
    nextAction.reset();
    nextAction.setLoop(
      ent.animation.loop ? THREE.LoopRepeat : THREE.LoopOnce,
      Infinity
    );
    nextAction.clampWhenFinished = !ent.animation.loop;
    nextAction.play();

    if (rt.currentClip) {
      const prev = rt.actions.get(rt.currentClip);
      if (prev) {
        prev.crossFadeTo(nextAction, ent.animation.crossfadeSec || 0.3, true);
      }
    }
    rt.currentClip = desired;
  }

  private applyEntityMorphs(
    rt: LoadedEntityRuntime,
    morphs: Record<string, number>
  ): void {
    for (const mesh of rt.morphMeshes) {
      if (!mesh.morphTargetDictionary || !mesh.morphTargetInfluences) continue;
      for (const [name, val] of Object.entries(morphs)) {
        const idx = mesh.morphTargetDictionary[name];
        if (idx !== undefined) {
          mesh.morphTargetInfluences[idx] = Math.max(0, Math.min(1, val));
        }
      }
    }
  }

  public removeEntityRuntime(id: string): void {
    const rt = this.entities.get(id);
    if (!rt) return;
    if (this.selectedEntityId === id) {
      this.transformControls?.detach();
      this.selectedEntityId = null;
    }
    rt.mixer?.stopAllAction();
    // Ink hulls share the original geometry — detach them before the tree goes away.
    if (rt.anime) {
      disposeAnimeLook(rt.model, rt.anime);
      rt.anime = null;
    }
    this.scene.remove(rt.root);
    this.scene.remove(rt.selectionBox);
    if (rt.skeletonHelper) this.scene.remove(rt.skeletonHelper);
    this.physics.removeEntityBody(id);
    this.audio.removeEntityVoice(id);
    this.entities.delete(id);
  }

  public getRuntimeEntityInfo(id: string): RuntimeEntityInfo | null {
    const rt = this.entities.get(id);
    if (!rt) return null;
    return {
      id,
      loaded: true,
      animations: [...rt.clips.keys()],
      morphTargets: rt.morphNames,
      boneCount: rt.boneCount,
      triangleCount: rt.triangleCount,
      nodeNames: rt.nodeNames.slice(0, 80),
    };
  }

  public selectEntity(id: string | null): void {
    this.selectedEntityId = id;
    for (const [eid, rt] of this.entities) {
      rt.selectionBox.visible = eid === id && rt.config.visible;
      if (eid === id) rt.selectionBox.update();
    }
    if (!id) {
      this.transformControls?.detach();
      return;
    }
    const rt = this.entities.get(id);
    if (rt) this.attachGizmo(rt);
  }

  private attachGizmo(rt: LoadedEntityRuntime): void {
    if (!this.transformControls) return;
    if (this.gizmoMode === "select" || this.viewMode !== "scene") {
      this.transformControls.detach();
      return;
    }
    this.transformControls.setMode(this.gizmoMode);
    this.transformControls.attach(rt.root);
  }

  public setGizmoMode(mode: GizmoMode): void {
    this.gizmoMode = mode;
    if (!this.transformControls) return;
    if (mode === "select" || !this.selectedEntityId) {
      this.transformControls.detach();
      return;
    }
    const rt = this.entities.get(this.selectedEntityId);
    if (rt) {
      this.transformControls.setMode(mode);
      this.transformControls.attach(rt.root);
    }
  }

  public focusEntity(id: string): void {
    const rt = this.entities.get(id);
    if (!rt) return;
    const p = rt.root.position;
    const dist = Math.max(3.2, rt.config.targetSizeM * 1.65);
    this.camGoalPos = new THREE.Vector3(
      p.x + dist * 0.65,
      p.y + Math.max(1.4, rt.config.targetSizeM * 0.55),
      p.z + dist * 0.85
    );
    this.camGoalTarget = new THREE.Vector3(
      p.x,
      p.y + rt.config.targetSizeM * 0.38,
      p.z
    );
    this.camLerpSpeed = 5.5;
  }

  public applyCameraShot(shot: CameraShot, instant = false): void {
    this.freeCamera = false;
    const goalPos = new THREE.Vector3(...shot.position);
    const goalTarget = new THREE.Vector3(...shot.target);

    // `followEntityId` used to be inert metadata; honouring it means a shot survives an
    // actor that moves (root motion preserved, or a timeline position track) — the camera
    // keeps its composition instead of losing the subject off-frame.
    const followed = shot.followEntityId ? this.entities.get(shot.followEntityId) : null;
    this.follow =
      followed && shot.followEntityId
        ? {
            entityId: shot.followEntityId,
            anchor: followed.root.position.clone(),
            applied: new THREE.Vector3(0, 0, 0),
          }
        : null;
    if (instant || !this.controls) {
      this.camera.position.copy(goalPos);
      this.controls?.target.copy(goalTarget);
      this.camera.fov = shot.fov;
      this.camera.updateProjectionMatrix();
      this.controls?.update();
      this.camGoalPos = null;
      this.camGoalTarget = null;
      this.camGoalFov = null;
    } else {
      this.camGoalPos = goalPos;
      this.camGoalTarget = goalTarget;
      this.camGoalFov = shot.fov;
      this.camLerpSpeed = 4.2;
    }
  }

  public getCurrentCameraState(): { position: Vec3; target: Vec3; fov: number } {
    const t = this.controls?.target ?? new THREE.Vector3();
    return {
      position: [
        Number(this.camera.position.x.toFixed(2)),
        Number(this.camera.position.y.toFixed(2)),
        Number(this.camera.position.z.toFixed(2)),
      ],
      target: [
        Number(t.x.toFixed(2)),
        Number(t.y.toFixed(2)),
        Number(t.z.toFixed(2)),
      ],
      fov: Math.round(this.camera.fov),
    };
  }

  public triggerCameraShake(intensity = 0.6, duration = 0.6): void {
    this.shakeAmp = Math.max(this.shakeAmp, intensity);
    this.shakeTimer = Math.max(this.shakeTimer, duration);
  }

  public setViewMode(
    mode: ViewMode,
    regions?: GeoRegionRecord[],
    focusLatLon?: { lat: number; lon: number }
  ): void {
    if (this.viewMode === mode) return;
    this.viewMode = mode;
    this.transformControls?.detach();

    if (mode === "globe") {
      if (this.controls) {
        this.savedSceneCam = {
          pos: this.camera.position.clone(),
          target: this.controls.target.clone(),
          fov: this.camera.fov,
        };
        this.controls.maxPolarAngle = Math.PI;
        this.controls.minDistance = 13;
        this.controls.maxDistance = 52;
      }
      if (regions) this.globe.setRegions(regions);
      const lat = focusLatLon?.lat ?? this.sceneDoc?.geo.latitude ?? 28.2;
      const lon = focusLatLon?.lon ?? this.sceneDoc?.geo.longitude ?? 35.1;
      const goal = this.globe.getCameraGoalForLatLon(lat, lon, 26);
      this.camera.position.copy(goal);
      this.controls?.target.set(0, 0, 0);
      this.camera.fov = 42;
      this.camera.updateProjectionMatrix();
      this.controls?.update();
    } else {
      if (this.controls) {
        this.controls.maxPolarAngle = Math.PI * 0.492;
        this.controls.minDistance = 1.2;
        this.controls.maxDistance = 95;
      }
      if (this.savedSceneCam) {
        this.camera.position.copy(this.savedSceneCam.pos);
        this.controls?.target.copy(this.savedSceneCam.target);
        this.camera.fov = this.savedSceneCam.fov;
        this.camera.updateProjectionMatrix();
        this.controls?.update();
      }
      if (this.selectedEntityId) {
        const rt = this.entities.get(this.selectedEntityId);
        if (rt) this.attachGizmo(rt);
      }
    }
    this.audio.playWhoosh();
  }

  public flyToGlobeLatLon(lat: number, lon: number, distance = 22): void {
    if (this.viewMode !== "globe") return;
    this.camGoalPos = this.globe.getCameraGoalForLatLon(lat, lon, distance);
    this.camGoalTarget = new THREE.Vector3(0, 0, 0);
    this.camLerpSpeed = 3.6;
  }

  public setGlobeRegions(regions: GeoRegionRecord[], selectedId: string | null): void {
    this.globe.setRegions(regions, selectedId);
  }

  // Timeline Controls
  public play(): void {
    this.audio.unlock();
    this.isPlaying = true;
    this.freeCamera = false;
    this.bus.emit({ type: "timeline:state", time: this.currentTime, data: { playing: true } });
  }

  public pause(): void {
    this.isPlaying = false;
    this.bus.emit({ type: "timeline:state", time: this.currentTime, data: { playing: false } });
  }

  public stop(): void {
    this.isPlaying = false;
    this.seek(0);
    this.bus.emit({ type: "timeline:state", time: 0, data: { playing: false } });
  }

  public seek(timeSec: number): void {
    const dur = this.sceneDoc?.timeline.durationSec ?? 24;
    this.currentTime = Math.max(0, Math.min(dur, timeSec));
    this.firedEvents.clear();
    this.activeCutId = null;
    // Mark events strictly before seek time as already fired so scrubbing doesn't spam explosions
    if (this.sceneDoc) {
      for (const ev of this.sceneDoc.timeline.events) {
        if (ev.time < this.currentTime - 0.05) {
          this.firedEvents.add(ev.id);
        }
      }
    }
    this.evaluateTimeline(this.currentTime, false);
    this.bus.emit({ type: "timeline:tick", time: this.currentTime });
  }

  public syncTimelineDoc(doc: UfuqSceneDocument): void {
    this.sceneDoc = doc;
  }

  private evaluateTimeline(t: number, fireOneShots: boolean): void {
    const doc = this.sceneDoc;
    if (!doc) return;

    // 1. Camera cuts
    if (!this.freeCamera && this.viewMode === "scene") {
      const cuts = [...doc.timeline.cameraCuts].sort((a, b) => a.time - b.time);
      let activeCut = cuts[0];
      for (const c of cuts) {
        if (c.time <= t + 0.001) activeCut = c;
      }
      if (activeCut && activeCut.id !== this.activeCutId) {
        this.activeCutId = activeCut.id;
        const cam = doc.cameras.find((c) => c.id === activeCut.cameraId);
        if (cam) {
          this.applyCameraShot(cam, activeCut.transitionSec <= 0.05);
          this.bus.emit({
            type: "camera:cut",
            time: t,
            targetId: cam.id,
          });
        }
      }
    }

    // 2. Group keyframes by targetType:targetId:property
    const groups = new Map<string, TimelineKeyframe[]>();
    for (const kf of doc.timeline.keyframes) {
      const key = `${kf.targetType}:${kf.targetId}:${kf.property}`;
      let arr = groups.get(key);
      if (!arr) {
        arr = [];
        groups.set(key, arr);
      }
      arr.push(kf);
    }

    for (const [, list] of groups) {
      list.sort((a, b) => a.time - b.time);
      if (list.length === 0) continue;
      let prev = list[0];
      let next = list[list.length - 1];
      for (let i = 0; i < list.length - 1; i++) {
        if (t >= list[i].time && t <= list[i + 1].time) {
          prev = list[i];
          next = list[i + 1];
          break;
        }
      }
      const span = Math.max(0.0001, next.time - prev.time);
      const rawU = t <= prev.time ? 0 : t >= next.time ? 1 : (t - prev.time) / span;
      const u = easeValue(rawU, prev.easing);

      if (prev.targetType === "entity") {
        const rt = this.entities.get(prev.targetId);
        if (!rt) continue;
        if (prev.property === "position" && Array.isArray(prev.value) && Array.isArray(next.value)) {
          const v = lerpVec3(prev.value, next.value, u);
          const groundY =
            rt.config.groundSnap && this.currentBiome
              ? Math.max(v[1], sampleTerrainHeight(v[0], v[2], this.currentBiome))
              : v[1];
          rt.root.position.set(v[0], groundY, v[2]);
          this.physics.syncKinematic(rt.config.id, [v[0], groundY, v[2]], rt.config.rotation, rt.halfExtents[1]);
          // Auto-spin wheels proportionally when vehicle moves along timeline
          const dist = Math.hypot(next.value[0] - prev.value[0], next.value[2] - prev.value[2]);
          if (dist > 0.2 && rawU > 0 && rawU < 1 && this.isPlaying) {
            for (const j of rt.config.joints) {
              if (j.kind === "wheel" || j.kind === "axle") {
                const cur = rt.jointSpinAngle.get(j.nodeName) ?? 0;
                rt.jointSpinAngle.set(j.nodeName, cur + 0.16);
              }
            }
          }
        } else if (prev.property === "rotation" && Array.isArray(prev.value) && Array.isArray(next.value)) {
          const v = lerpVec3(prev.value, next.value, u);
          rt.root.rotation.set(
            THREE.MathUtils.degToRad(v[0]),
            THREE.MathUtils.degToRad(v[1]),
            THREE.MathUtils.degToRad(v[2])
          );
        }
      } else if (
        prev.targetType === "camera" &&
        !this.freeCamera &&
        this.viewMode === "scene"
      ) {
        const activeCut = doc.timeline.cameraCuts.find((c) => c.id === this.activeCutId);
        if (activeCut && activeCut.cameraId === prev.targetId) {
          if (prev.property === "position" && Array.isArray(prev.value) && Array.isArray(next.value)) {
            const v = lerpVec3(prev.value, next.value, u);
            this.camera.position.set(v[0], v[1], v[2]);
            this.camGoalPos = null;
          }
          // Continuous aim + zoom: without these a "shot" can only teleport, never dolly
          // or push in — the two moves that carry almost all cinematic weight.
          if (prev.property === "target" && Array.isArray(prev.value) && Array.isArray(next.value)) {
            const v = lerpVec3(prev.value, next.value, u);
            if (this.controls) {
              this.controls.target.set(v[0], v[1], v[2]);
            }
            this.camGoalTarget = null;
          }
          if (prev.property === "fov" && typeof prev.value === "number" && typeof next.value === "number") {
            // Keyframe value is vertical FOV in degrees (the Timeline panel authors it directly).
            this.camera.fov = THREE.MathUtils.lerp(prev.value, next.value, u);
            this.camera.updateProjectionMatrix();
            this.camGoalFov = null;
          }
        }
      } else if (prev.targetType === "environment" && this.sceneDoc) {
        // Golden-hour drift inside a single shot (sunElevation / ambientIntensity / exposure)
        const envProp = prev.property;
        if (
          typeof prev.value === "number" &&
          typeof next.value === "number" &&
          (envProp === "sunElevation" || envProp === "ambientIntensity" || envProp === "exposure")
        ) {
          const env = this.sceneDoc.environment;
          const v = THREE.MathUtils.lerp(prev.value, next.value, u);
          if (envProp === "sunElevation") env.sunElevation = v;
          else if (envProp === "ambientIntensity") env.ambientIntensity = v;
          else env.exposure = v;
          // Re-seed the sky/sun/fog from the animated environment.
          this.applyEnvironment(env);
        }
      }
    }

    // 3. One-shot synchronized timeline events
    if (fireOneShots) {
      for (const ev of doc.timeline.events) {
        if (ev.time <= t && !this.firedEvents.has(ev.id)) {
          this.firedEvents.add(ev.id);
          if (ev.type === "vfx_explosion") {
            this.bus.emit({
              type: "vfx:explosion",
              time: t,
              position: ev.position ?? [0, 0.4, -5],
              intensity: Number(ev.payload.intensity ?? 1.2),
            });
          } else if (ev.type === "vfx_sparks") {
            this.bus.emit({
              type: "vfx:sparks",
              time: t,
              position: ev.position ?? [0, 1, 0],
              intensity: Number(ev.payload.intensity ?? 1),
            });
          } else if (ev.type === "vfx_dust") {
            this.bus.emit({
              type: "vfx:dust",
              time: t,
              position: ev.position ?? [0, 0.2, 0],
              intensity: Number(ev.payload.intensity ?? 1),
            });
          } else if (ev.type === "camera_shake") {
            this.bus.emit({
              type: "camera:shake",
              time: t,
              intensity: Number(ev.payload.intensity ?? 0.7),
              data: { duration: Number(ev.payload.duration ?? 0.7) },
            });
          } else if (ev.type === "anim_switch" && ev.targetId) {
            const rt = this.entities.get(ev.targetId);
            const clip = String(ev.payload.clip ?? "");
            if (rt && clip) {
              rt.config.animation.activeClip = clip;
              rt.config.animation.playing = true;
              this.applyEntityAnimation(rt, rt.config);
              this.bus.emit({
                type: "anim:switch",
                time: t,
                targetId: ev.targetId,
                data: { clip },
              });
            }
          }
        }
      }
    }
  }

  // Real PNG Screenshot capture
  public captureScreenshot(): string | null {
    if (!this.renderer) return null;
    if (this.viewMode === "scene" && this.renderConfig?.mode === "anime" && this.postFx) {
      // Grab the graded frame (bloom + letterbox) — a raw renderer.render() would drop it.
      this.postFx.renderFrame();
    } else {
      this.renderer.render(
        this.viewMode === "globe" ? this.globe.scene : this.scene,
        this.camera
      );
    }
    return this.renderer.domElement.toDataURL("image/png");
  }

  // Real WebM Video Recording (canvas + 3D spatial audio mix!)
  public startRecording(): boolean {
    if (!this.renderer || typeof MediaRecorder === "undefined") return false;
    try {
      this.audio.unlock();
      const canvasStream = this.renderer.domElement.captureStream(30);
      const audioStream = this.audio.getMediaStream();
      const combined = new MediaStream([
        ...canvasStream.getVideoTracks(),
        ...(audioStream ? audioStream.getAudioTracks() : []),
      ]);
      const mime = MediaRecorder.isTypeSupported("video/webm;codecs=vp9")
        ? "video/webm;codecs=vp9"
        : "video/webm";
      this.recordedChunks = [];
      this.mediaRecorder = new MediaRecorder(combined, {
        mimeType: mime,
        videoBitsPerSecond: 3_500_000,
      });
      this.mediaRecorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) this.recordedChunks.push(ev.data);
      };
      this.recordStartAt = performance.now();
      this.mediaRecorder.start(250);
      return true;
    } catch (err) {
      console.error("MediaRecorder start error:", err);
      return false;
    }
  }

  public stopRecording(): Promise<{ blob: Blob; durationSec: number } | null> {
    return new Promise((resolve) => {
      if (!this.mediaRecorder || this.mediaRecorder.state === "inactive") {
        resolve(null);
        return;
      }
      const rec = this.mediaRecorder;
      const durationSec = Math.max(
        0.5,
        Number(((performance.now() - this.recordStartAt) / 1000).toFixed(1))
      );
      rec.onstop = () => {
        const blob = new Blob(this.recordedChunks, { type: "video/webm" });
        this.recordedChunks = [];
        this.mediaRecorder = null;
        resolve({ blob, durationSec });
      };
      rec.stop();
    });
  }

  private loop = (now: number): void => {
    if (this.disposed) return;
    this.rafId = requestAnimationFrame(this.loop);

    const dt = Math.min(0.05, Math.max(0.001, (now - this.lastNow) / 1000));
    this.lastNow = now;

    // 1. Advance timeline when playing
    if (this.isPlaying && this.sceneDoc) {
      this.currentTime += dt;
      if (this.currentTime >= this.sceneDoc.timeline.durationSec) {
        if (this.sceneDoc.timeline.loop) {
          this.currentTime = 0;
          this.firedEvents.clear();
          this.activeCutId = null;
        } else {
          this.currentTime = this.sceneDoc.timeline.durationSec;
          this.pause();
        }
      }
      this.evaluateTimeline(this.currentTime, true);
      if (now - this.lastTickEmitAt > 60) {
        this.lastTickEmitAt = now;
        this.bus.emit({ type: "timeline:tick", time: this.currentTime });
      }
    }

    // 2. Step physics
    if (this.sceneDoc?.physics.enabled && this.viewMode === "scene") {
      this.physics.step(dt, this.sceneDoc.physics.timeScale);
    }

    // 3. Update entities (animations, mechanical joints, dynamic physics sync, spatial audio, attached VFX)
    for (const rt of this.entities.values()) {
      if (!rt.config.visible) continue;

      if (rt.mixer) {
        const sync = Boolean(rt.config.animation.syncToTimeline) && this.isPlaying;
        const clipName = rt.currentClip;
        const action = clipName ? rt.actions.get(clipName) : null;
        const clip = clipName ? rt.clips.get(clipName) : null;
        if (sync && action && clip) {
          // Directed scenario: the pose has to land on the exact frame the cut expects,
          // so the master timeline drives the action clock instead of the mixer free-running.
          const offset = rt.config.animation.clipOffsetSec ?? 0;
          const raw = this.currentTime * rt.config.animation.speed + offset;
          action.enabled = true;
          action.paused = true;
          action.time = rt.config.animation.loop
            ? ((raw % clip.duration) + clip.duration) % clip.duration
            : THREE.MathUtils.clamp(raw, 0, clip.duration);
          rt.mixer.update(0);
        } else {
          if (action && action.paused) action.paused = false;
          rt.mixer.update(dt);
        }

        // Root-motion extraction: cancel the clip's authored horizontal travel so the
        // actor stays exactly where the director parked them (vertical bob is kept —
        // killing it would float the character off the ground).
        if (
          rt.config.animation.rootMotion === "inPlace" &&
          rt.rootBone &&
          rt.bindRootLocal
        ) {
          rt.root.updateMatrixWorld(true);
          const now = rt.root.worldToLocal(rt.rootBone.getWorldPosition(new THREE.Vector3()));
          const dx = now.x - rt.bindRootLocal[0];
          const dz = now.z - rt.bindRootLocal[2];
          rt.model.position.set(
            rt.modelBasePos[0] - dx,
            rt.modelBasePos[1],
            rt.modelBasePos[2] - dz
          );
        } else if (
          rt.config.animation.rootMotion !== "inPlace" &&
          rt.modelBasePos &&
          (rt.model.position.x !== rt.modelBasePos[0] || rt.model.position.z !== rt.modelBasePos[2])
        ) {
          rt.model.position.set(
            rt.modelBasePos[0],
            rt.modelBasePos[1],
            rt.modelBasePos[2]
          );
        }
      }

      // Sync dynamic rigid body back to visual mesh
      if (rt.config.physics.type === "dynamic") {
        const body = this.physics.getEntityBody(rt.config.id);
        if (body) {
          rt.root.position.set(
            body.position.x,
            body.position.y - rt.halfExtents[1],
            body.position.z
          );
          rt.root.quaternion.set(
            body.quaternion.x,
            body.quaternion.y,
            body.quaternion.z,
            body.quaternion.w
          );
        }
      }

      // A clip owns its animated nodes. Applying a bind-pose mechanical joint after
      // mixer.update() would overwrite the clip quaternion and freeze Walk/Idle.
      // Manual joint controls remain available when no clip is selected.
      const animatedNodes = new Set<string>(
        rt.currentClip
          ? rt.clips.get(rt.currentClip)?.tracks.map((track) => {
              const separator = track.name.lastIndexOf(".");
              return separator > 0 ? track.name.slice(0, separator) : track.name;
            }) ?? []
          : []
      );
      // Mechanical joints (independent wheels, rotors, propellers, steering, lens, axles)
      for (const j of rt.config.joints) {
        if (animatedNodes.has(j.nodeName)) continue;
        const node = rt.jointNodes.get(j.nodeName);
        const base = rt.jointBaseEuler.get(j.nodeName);
        if (!node || !base) continue;

        let spin = rt.jointSpinAngle.get(j.nodeName) ?? 0;
        if (j.autoSpin) {
          const radPerSec = (j.rpm * Math.PI * 2) / 60;
          spin += radPerSec * dt;
          rt.jointSpinAngle.set(j.nodeName, spin);
        }
        const manualRad = THREE.MathUtils.degToRad(j.angleDeg);
        const total = manualRad + spin;

        node.rotation.copy(base);
        if (j.steerAxis && j.steerDeg) {
          node.rotation[j.steerAxis] += THREE.MathUtils.degToRad(j.steerDeg);
        }
        node.rotation[j.axis] += total;
      }

      // Subtle hover bob for flying drones when not grounded
      if (rt.config.category === "aircraft" && !rt.config.groundSnap && !this.isPlaying) {
        rt.model.position.y += Math.sin(now * 0.003 + rt.root.position.x) * 0.0008;
      }

      // Footstep spatial audio synced to walk/run animation
      if (
        rt.config.audio.enabled &&
        rt.config.audio.profile === "footsteps" &&
        rt.currentClip &&
        /walk|run/i.test(rt.currentClip) &&
        rt.config.animation.playing
      ) {
        const cadence = /run/i.test(rt.currentClip) ? 3.2 : 1.9;
        rt.footstepPhase += dt * cadence * rt.config.animation.speed;
        if (rt.footstepPhase >= 1) {
          rt.footstepPhase -= 1;
          this.audio.playFootstep(
            [rt.root.position.x, rt.root.position.y, rt.root.position.z],
            rt.config.audio.volume
          );
        }
      }

      // Continuous spatial audio voice (engine / rotor / propeller / hum)
      this.audio.syncEntityVoice(
        rt.config.id,
        rt.config.audio.profile,
        [rt.root.position.x, rt.root.position.y + 1, rt.root.position.z],
        rt.config.audio.volume,
        rt.config.audio.pitch * (this.isPlaying ? 1.18 : 1),
        rt.config.audio.enabled && this.viewMode === "scene"
      );

      // Attached continuous VFX (e.g., wheel dust when moving/spinning)
      if (rt.config.attachedVfx && rt.config.attachedVfx !== "none") {
        const shouldEmit =
          rt.config.attachedVfx !== "dust" ||
          this.isPlaying ||
          rt.config.joints.some((j) => j.autoSpin);
        if (shouldEmit) {
          this.vfx.emitContinuous(
            rt.config.attachedVfx,
            [rt.root.position.x, rt.root.position.y + 0.15, rt.root.position.z],
            0.7,
            dt
          );
        }
      }

      if (rt.selectionBox.visible) {
        rt.selectionBox.update();
      }
    }

    // 4. World VFX emitters & water ripple
    if (this.sceneDoc && this.viewMode === "scene") {
      for (const em of this.sceneDoc.vfxEmitters) {
        if (em.active) {
          this.vfx.emitContinuous(em.type, em.position, em.intensity, dt);
        }
      }
      if (this.terrain?.waterMesh) {
        this.terrain.waterMesh.position.y = -0.55 + Math.sin(now * 0.0012) * 0.06;
      }
    }

    const activeParticles =
      this.viewMode === "scene"
        ? this.vfx.update(
            dt,
            this.camera.position,
            this.sceneDoc?.environment.windSpeed ?? 4
          )
        : 0;

    if (this.viewMode === "globe") {
      this.globe.update(dt);
    }

    // 4b. Anime eye pass: the discs are flat, so keep them only while the face is
    // genuinely turned toward the lens (see updateAnimeFace).
    if (this.renderConfig?.mode === "anime") {
      for (const rt of this.entities.values()) {
        if (rt.anime?.face) updateAnimeFace(rt.anime.face, this.camera.position);
      }
    }

    // 5. Smooth camera glide & shake
    // Actor lock first: translate the whole authored framing by whatever the subject moved
    // this frame, so the glide below eases toward the *shifted* goal.
    if (this.follow) {
      const rt = this.entities.get(this.follow.entityId);
      if (rt) {
        const delta = rt.root.position.clone().sub(this.follow.anchor);
        const step = delta.clone().sub(this.follow.applied);
        if (step.lengthSq() > 1e-8) {
          this.camera.position.add(step);
          if (this.controls) this.controls.target.add(step);
          if (this.camGoalPos) this.camGoalPos.add(step);
          if (this.camGoalTarget) this.camGoalTarget.add(step);
          this.follow.applied.copy(delta);
        }
      } else {
        this.follow = null;
      }
    }
    if (this.camGoalPos && this.controls) {
      const k = 1 - Math.exp(-this.camLerpSpeed * dt);
      this.camera.position.lerp(this.camGoalPos, k);
      if (this.camGoalTarget) {
        this.controls.target.lerp(this.camGoalTarget, k);
      }
      if (this.camGoalFov !== null) {
        this.camera.fov += (this.camGoalFov - this.camera.fov) * k;
        this.camera.updateProjectionMatrix();
      }
      if (this.camera.position.distanceTo(this.camGoalPos) < 0.05) {
        this.camGoalPos = null;
        this.camGoalTarget = null;
        this.camGoalFov = null;
      }
    }

    this.controls?.update();

    let shakeX = 0;
    let shakeY = 0;
    if (this.shakeTimer > 0) {
      this.shakeTimer -= dt;
      const amp = this.shakeAmp * Math.max(0, this.shakeTimer);
      shakeX = (Math.random() - 0.5) * amp * 0.35;
      shakeY = (Math.random() - 0.5) * amp * 0.35;
      this.camera.position.x += shakeX;
      this.camera.position.y += shakeY;
      if (this.shakeTimer <= 0) this.shakeAmp = 0;
    }

    // Update 3D audio listener to match active camera
    const fwd = new THREE.Vector3();
    this.camera.getWorldDirection(fwd);
    this.audio.updateListener(
      [this.camera.position.x, this.camera.position.y, this.camera.position.z],
      [fwd.x, fwd.y, fwd.z],
      [0, 1, 0]
    );

    // Falling petals follow the scene wind so a still frame still reads as motion
    if (this.petalField) {
      this.petalField.update(dt, this.currentTime, this.sceneDoc?.environment.windSpeed ?? 4);
    }

    // 6. Render (composer path adds bloom + grade + letterbox for the anime style)
    if (this.renderer) {
      const useComposer =
        this.viewMode === "scene" && this.renderConfig?.mode === "anime" && Boolean(this.postFx);
      if (!(useComposer && this.postFx?.render(dt))) {
        this.renderer.render(
          this.viewMode === "globe" ? this.globe.scene : this.scene,
          this.camera
        );
      }
    }

    // Undo shake offset so OrbitControls stays centered
    if (shakeX !== 0 || shakeY !== 0) {
      this.camera.position.x -= shakeX;
      this.camera.position.y -= shakeY;
    }

    // 7. Telemetry (throttled ~2Hz)
    this.fpsAccum += 1 / dt;
    this.fpsFrames++;
    if (now - this.lastTelemetryAt > 500) {
      const fps = Math.round(this.fpsAccum / Math.max(1, this.fpsFrames));
      const info = this.renderer?.info;
      const telemetry: EngineTelemetry = {
        fps,
        frameMs: Number((1000 / Math.max(1, fps)).toFixed(1)),
        drawCalls: info?.render.calls ?? 0,
        triangles: info?.render.triangles ?? 0,
        geometries: info?.memory.geometries ?? 0,
        textures: info?.memory.textures ?? 0,
        physicsBodies: this.physics.getBodyCount(),
        activeParticles,
        loadedEntities: this.entities.size,
        totalEntities: this.sceneDoc?.entities.length ?? 0,
        quality: this.quality,
        webglSupported: this.webglSupported,
      };
      this.bus.emit({
        type: "telemetry:update",
        time: this.currentTime,
        data: { telemetry },
      });
      this.fpsAccum = 0;
      this.fpsFrames = 0;
      this.lastTelemetryAt = now;
    }
  };

  public dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.rafId);
    this.resizeObserver?.disconnect();
    if (this.renderer) {
      this.renderer.domElement.removeEventListener("pointerdown", this.onPointerDown);
      this.renderer.domElement.removeEventListener("pointerup", this.onPointerUp);
    }
    this.transformControls?.dispose();
    this.controls?.dispose();
    for (const id of [...this.entities.keys()]) this.removeEntityRuntime(id);
    if (this.petalField) {
      this.scene.remove(this.petalField.points);
      this.petalField.dispose();
      this.petalField = null;
    }
    if (this.animeLights) {
      this.scene.remove(this.animeLights.group);
      this.animeLights = null;
    }
    this.postFx?.dispose();
    this.postFx = null;
    this.terrain?.dispose();
    this.vfx.dispose();
    this.physics.dispose();
    this.audio.dispose();
    this.globe.dispose();
    this.envRenderTarget?.dispose();
    this.pmrem?.dispose();
    this.dracoLoader.dispose();
    this.renderer?.dispose();
    if (this.renderer?.domElement.parentNode === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
    this.bus.clear();
  }
}
