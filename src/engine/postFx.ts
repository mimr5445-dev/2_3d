import * as THREE from "three";
import { EffectComposer } from "three/examples/jsm/postprocessing/EffectComposer.js";
import { RenderPass } from "three/examples/jsm/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/examples/jsm/postprocessing/UnrealBloomPass.js";
import { ShaderPass } from "three/examples/jsm/postprocessing/ShaderPass.js";
import { OutputPass } from "three/examples/jsm/postprocessing/OutputPass.js";

/**
 * Cinematic post chain for the anime pipeline.
 *
 * Ordered deliberately: render → bloom (glowing rim/accents bleed like painted light) →
 * grade (letterbox bars, vignette, film grain, saturation lift) → OutputPass (tone map +
 * sRGB). Everything is optional and quality-gated so a low-end phone keeps the plain path.
 */

export interface PostFxConfig {
  enabled: boolean;
  bloom: boolean;
  bloomStrength: number;
  bloomRadius: number;
  bloomThreshold: number;
  /** 0..0.3 — height of the cinematic black bars as a fraction of frame height */
  letterbox: number;
  /** 0..1 darkening at the corners */
  vignette: number;
  /** 0..0.2 animated film grain */
  grain: number;
  /** 1 = neutral, >1 pushes the saturated anime palette */
  saturation: number;
  /** subtle cool-shadow / warm-highlight split tone */
  splitTone: number;
}

export const DEFAULT_POST_FX: PostFxConfig = {
  enabled: true,
  bloom: true,
  bloomStrength: 0.62,
  bloomRadius: 0.72,
  bloomThreshold: 0.78,
  letterbox: 0.0,
  vignette: 0.28,
  grain: 0.035,
  saturation: 1.12,
  splitTone: 0.16,
};

export const ANIME_POST_FX: PostFxConfig = {
  ...DEFAULT_POST_FX,
  bloomStrength: 0.78,
  bloomRadius: 0.8,
  bloomThreshold: 0.7,
  letterbox: 0.115,
  vignette: 0.38,
  grain: 0.05,
  saturation: 1.2,
  splitTone: 0.24,
};

const GradeShader = {
  name: "UfuqAnimeGrade",
  uniforms: {
    tDiffuse: { value: null as THREE.Texture | null },
    uTime: { value: 0 },
    uLetterbox: { value: 0 },
    uVignette: { value: 0.28 },
    uGrain: { value: 0.03 },
    uSaturation: { value: 1.1 },
    uSplitTone: { value: 0.15 },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUfuqUv;
    void main() {
      vUfuqUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1.0 );
    }
  `,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform float uTime;
    uniform float uLetterbox;
    uniform float uVignette;
    uniform float uGrain;
    uniform float uSaturation;
    uniform float uSplitTone;
    varying vec2 vUfuqUv;

    float hash(vec2 p) {
      return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
    }

    void main() {
      vec2 uvc = vUfuqUv;
      vec4 tex = texture2D(tDiffuse, uvc);
      vec3 col = tex.rgb;

      // saturation around luma, then a warm-highlight / cool-shadow push
      float luma = dot(col, vec3(0.2126, 0.7152, 0.0722));
      col = mix(vec3(luma), col, uSaturation);
      vec3 warm = col * vec3(1.055, 1.0, 0.925);
      vec3 cool = col * vec3(0.93, 0.98, 1.11);
      col = mix(col, luma > 0.55 ? warm : cool, uSplitTone);

      // corner falloff keeps the eye on the character like a painted matte
      vec2 d = uvc - 0.5;
      float vig = 1.0 - dot(d, d) * uVignette * 2.4;
      col *= clamp(vig, 0.0, 1.0);

      // animated grain — cheap, deterministic per frame
      float g = hash(uvc * 1024.0 + floor(uTime * 24.0)) - 0.5;
      col += g * uGrain;

      // cinematic bars
      float bars = step(uLetterbox, uvc.y) * step(uLetterbox, 1.0 - uvc.y);
      col *= bars;

      gl_FragColor = vec4(max(col, vec3(0.0)), tex.a);
    }
  `,
};

export class UfuqPostFx {
  private composer: EffectComposer | null = null;
  private bloomPass: UnrealBloomPass | null = null;
  private gradePass: ShaderPass | null = null;
  private renderPass: RenderPass | null = null;
  private outputPass: OutputPass | null = null;
  private cfg: PostFxConfig = { ...DEFAULT_POST_FX };
  private clock = 0;
  private width = 1;
  private height = 1;

  constructor(
    private renderer: THREE.WebGLRenderer,
    private scene: THREE.Scene,
    private camera: THREE.Camera
  ) {}

  private ensure() {
    if (this.composer) return;
    const composer = new EffectComposer(this.renderer);
    this.renderPass = new RenderPass(this.scene, this.camera);
    composer.addPass(this.renderPass);

    this.bloomPass = new UnrealBloomPass(
      new THREE.Vector2(this.width, this.height),
      this.cfg.bloomStrength,
      this.cfg.bloomRadius,
      this.cfg.bloomThreshold
    );
    composer.addPass(this.bloomPass);

    this.gradePass = new ShaderPass(GradeShader);
    composer.addPass(this.gradePass);

    this.outputPass = new OutputPass();
    composer.addPass(this.outputPass);

    composer.setSize(this.width, this.height);
    this.composer = composer;
  }

  public setConfig(cfg: Partial<PostFxConfig>): void {
    this.cfg = { ...this.cfg, ...cfg };
    if (this.bloomPass) {
      this.bloomPass.strength = this.cfg.bloomStrength;
      this.bloomPass.radius = this.cfg.bloomRadius;
      this.bloomPass.threshold = this.cfg.bloomThreshold;
      this.bloomPass.enabled = this.cfg.bloom && this.cfg.enabled;
    }
    if (this.gradePass) {
      const u = this.gradePass.uniforms as Record<string, { value: number }>;
      u.uLetterbox.value = this.cfg.letterbox;
      u.uVignette.value = this.cfg.vignette;
      u.uGrain.value = this.cfg.grain;
      u.uSaturation.value = this.cfg.saturation;
      u.uSplitTone.value = this.cfg.splitTone;
    }
  }

  /** The composer holds hard refs to scene/camera — re-point them when the view changes. */
  public setTargets(scene: THREE.Scene, camera: THREE.Camera): void {
    if (this.renderPass) {
      this.renderPass.scene = scene;
      this.renderPass.camera = camera;
    }
  }

  public getConfig(): PostFxConfig {
    return { ...this.cfg };
  }

  /** @returns true when the composer drew this frame (caller must not render again). */
  public render(dt: number): boolean {
    if (!this.cfg.enabled) return false;
    this.ensure();
    if (!this.composer) return false;
    this.clock += dt;
    if (this.gradePass) {
      const u = this.gradePass.uniforms as Record<string, { value: number }>;
      u.uTime.value = this.clock;
      u.uLetterbox.value = this.cfg.letterbox;
      u.uVignette.value = this.cfg.vignette;
      u.uGrain.value = this.cfg.grain;
      u.uSaturation.value = this.cfg.saturation;
      u.uSplitTone.value = this.cfg.splitTone;
    }
    if (this.bloomPass) this.bloomPass.enabled = this.cfg.bloom;
    this.composer.render();
    return true;
  }

  /** One-off frame for screenshots (no grain time advance). */
  public renderFrame(): void {
    this.ensure();
    this.composer?.render();
  }

  /** EffectComposer multiplies by its own pixel ratio internally, so feed it CSS pixels. */
  public resize(width: number, height: number, pixelRatio: number): void {
    this.width = Math.max(1, Math.floor(width));
    this.height = Math.max(1, Math.floor(height));
    if (!this.composer) return;
    this.composer.setPixelRatio(pixelRatio);
    this.composer.setSize(this.width, this.height);
  }

  public dispose(): void {
    this.bloomPass?.dispose();
    this.gradePass?.dispose();
    this.outputPass?.dispose();
    this.renderPass?.dispose?.();
    this.composer?.dispose?.();
    this.composer = null;
  }
}
