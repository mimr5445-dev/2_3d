"use client";

import { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import {
  createCharacterModel,
  disposeCharacterModel,
} from "@/engine/characterModel";
import type { CharacterConfig } from "@/engine/character";

export type CharacterPreviewAnimation = "pose" | "Idle" | "Walk" | "Wave";

interface CharacterPreviewProps {
  config: CharacterConfig;
  animation: CharacterPreviewAnimation;
  playing: boolean;
}

export function CharacterPreview({
  config,
  animation,
  playing,
}: CharacterPreviewProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const rendererRef = useRef<THREE.WebGLRenderer | null>(null);
  const sceneRef = useRef<THREE.Scene | null>(null);
  const cameraRef = useRef<THREE.PerspectiveCamera | null>(null);
  const controlsRef = useRef<OrbitControls | null>(null);
  const modelRef = useRef<THREE.Group | null>(null);
  const mixerRef = useRef<THREE.AnimationMixer | null>(null);
  const clipsRef = useRef<THREE.AnimationClip[]>([]);
  const playingRef = useRef(playing);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    playingRef.current = playing;
  }, [playing]);

  useEffect(() => {
    const mount = mountRef.current;
    if (!mount) return;
    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false });
    } catch {
      queueMicrotask(() =>
        setError("المعاينة ثلاثية الأبعاد تحتاج إلى متصفح يدعم WebGL2.")
      );
      return;
    }
    rendererRef.current = renderer;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.15;
    renderer.domElement.className = "h-full w-full";
    renderer.domElement.setAttribute(
      "aria-label",
      "معاينة الشخصية ثلاثية الأبعاد"
    );
    mount.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color("#0b1220");
    sceneRef.current = scene;
    const camera = new THREE.PerspectiveCamera(38, 1, 0.05, 100);
    camera.position.set(2.7, 2.1, 3.8);
    cameraRef.current = camera;
    const controls = new OrbitControls(camera, renderer.domElement);
    controls.target.set(0, 0.95, 0);
    controls.enableDamping = true;
    controls.dampingFactor = 0.08;
    controls.minDistance = 1.4;
    controls.maxDistance = 8;
    controls.maxPolarAngle = Math.PI * 0.52;
    controls.update();
    controlsRef.current = controls;

    scene.add(new THREE.HemisphereLight("#dbeafe", "#172033", 2.1));
    const key = new THREE.DirectionalLight("#fff7ed", 3.2);
    key.position.set(3, 5, 4);
    key.castShadow = true;
    scene.add(key);
    const rim = new THREE.DirectionalLight("#22d3ee", 1.8);
    rim.position.set(-3, 2, -3);
    scene.add(rim);
    const grid = new THREE.GridHelper(8, 16, "#334155", "#1e293b");
    grid.position.y = -0.012;
    scene.add(grid);
    const ground = new THREE.Mesh(
      new THREE.CircleGeometry(2.8, 48),
      new THREE.MeshStandardMaterial({
        color: "#111c2e",
        roughness: 0.9,
        metalness: 0.05,
        transparent: true,
        opacity: 0.72,
      })
    );
    ground.rotation.x = -Math.PI / 2;
    ground.position.y = -0.02;
    scene.add(ground);

    const resize = () => {
      const width = Math.max(1, mount.clientWidth);
      const height = Math.max(1, mount.clientHeight);
      renderer.setSize(width, height, false);
      camera.aspect = width / height;
      camera.updateProjectionMatrix();
    };
    const observer = new ResizeObserver(resize);
    observer.observe(mount);
    resize();

    const clock = new THREE.Clock();
    let frame = 0;
    const animate = () => {
      frame = requestAnimationFrame(animate);
      const delta = clock.getDelta();
      if (mixerRef.current) {
        mixerRef.current.update(playingRef.current ? delta : 0);
      }
      controls.update();
      renderer.render(scene, camera);
    };
    animate();

    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      controls.dispose();
      if (modelRef.current) disposeCharacterModel(modelRef.current);
      modelRef.current = null;
      mixerRef.current = null;
      scene.traverse((object) => {
        const candidate = object as THREE.Mesh;
        if (!candidate.isMesh) return;
        candidate.geometry.dispose();
        const materials = Array.isArray(candidate.material)
          ? candidate.material
          : [candidate.material];
        materials.forEach((material) => material.dispose());
      });
      renderer.dispose();
      renderer.domElement.remove();
      rendererRef.current = null;
      sceneRef.current = null;
      cameraRef.current = null;
      controlsRef.current = null;
    };
  }, []);

  useEffect(() => {
    const scene = sceneRef.current;
    if (!scene) return;
    if (modelRef.current) {
      scene.remove(modelRef.current);
      disposeCharacterModel(modelRef.current);
      modelRef.current = null;
    }
    mixerRef.current?.stopAllAction();
    mixerRef.current = null;
    const model = createCharacterModel(config);
    modelRef.current = model.root;
    clipsRef.current = model.animations;
    scene.add(model.root);
    const mixer = new THREE.AnimationMixer(model.root);
    mixerRef.current = mixer;
    if (cameraRef.current) {
      cameraRef.current.position.set(2.7, config.height * 1.15, 3.8);
      controlsRef.current?.target.set(0, config.height * 0.52, 0);
      controlsRef.current?.update();
    }
  }, [config]);

  useEffect(() => {
    const mixer = mixerRef.current;
    if (!mixer) return;
    mixer.stopAllAction();
    if (animation !== "pose") {
      const clip = clipsRef.current.find((candidate) => candidate.name === animation);
      if (clip) {
        const action = mixer.clipAction(clip);
        action.reset();
        action.setLoop(THREE.LoopRepeat, Infinity);
        action.play();
      }
    }
    mixer.timeScale = playing ? 1 : 0;
  }, [animation, playing, config]);

  return (
    <div className="relative overflow-hidden rounded-xl border border-cyan-400/25 bg-[#0b1220]">
      <div ref={mountRef} className="h-64 w-full sm:h-72" />
      {error && (
        <div className="absolute inset-0 flex items-center justify-center p-5 text-center text-xs leading-relaxed text-amber-200">
          {error}
        </div>
      )}
      <div className="pointer-events-none absolute inset-x-2 bottom-2 flex items-center justify-between gap-2 text-[9px] text-slate-400">
        <span>اسحب للدوران · عجلة للتقريب</span>
        <span className="rounded bg-black/45 px-1.5 py-0.5 font-mono" dir="ltr">
          THREE / GLB
        </span>
      </div>
    </div>
  );
}
