import * as THREE from "three";
import type { GeoRegionRecord } from "./types";

export const GLOBE_RADIUS = 10;

export function latLonToVector3(
  lat: number,
  lon: number,
  radius = GLOBE_RADIUS
): THREE.Vector3 {
  const phi = THREE.MathUtils.degToRad(90 - lat);
  const theta = THREE.MathUtils.degToRad(lon + 180);
  const x = -radius * Math.sin(phi) * Math.cos(theta);
  const z = radius * Math.sin(phi) * Math.sin(theta);
  const y = radius * Math.cos(phi);
  return new THREE.Vector3(x, y, z);
}

/**
 * Interactive 3D Geographic Earth Globe with satellite PBR textures,
 * drifting cloud layer, GLSL Fresnel atmospheric halo, starfield,
 * lat/lon coordinate graticule, and tappable region pins.
 */
export class UfuqGlobeView {
  public readonly scene = new THREE.Scene();
  public readonly earthGroup = new THREE.Group();
  private cloudsMesh: THREE.Mesh;
  private markersGroup = new THREE.Group();
  private markerMeshes: Array<{ mesh: THREE.Mesh; ring: THREE.Mesh; region: GeoRegionRecord }> = [];
  private disposables: Array<{ dispose: () => void }> = [];
  private selectedId: string | null = null;
  private elapsed = 0;

  constructor() {
    this.scene.background = new THREE.Color("#03060c");

    // Starfield
    const starCount = 2200;
    const starGeo = new THREE.BufferGeometry();
    const starPos = new Float32Array(starCount * 3);
    for (let i = 0; i < starCount; i++) {
      const r = 110 + Math.random() * 140;
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.acos(2 * Math.random() - 1);
      starPos[i * 3] = r * Math.sin(phi) * Math.cos(theta);
      starPos[i * 3 + 1] = r * Math.cos(phi);
      starPos[i * 3 + 2] = r * Math.sin(phi) * Math.sin(theta);
    }
    starGeo.setAttribute("position", new THREE.BufferAttribute(starPos, 3));
    const starMat = new THREE.PointsMaterial({
      color: "#dbeafe",
      size: 0.7,
      transparent: true,
      opacity: 0.85,
      sizeAttenuation: true,
    });
    this.scene.add(new THREE.Points(starGeo, starMat));
    this.disposables.push(starGeo, starMat);

    // Lighting
    const sun = new THREE.DirectionalLight("#fff5e6", 2.8);
    sun.position.set(28, 16, 22);
    this.scene.add(sun);
    this.scene.add(new THREE.AmbientLight("#6ea8d8", 0.65));
    const rim = new THREE.DirectionalLight("#22d3ee", 0.8);
    rim.position.set(-22, -8, -18);
    this.scene.add(rim);

    // Earth sphere
    const loader = new THREE.TextureLoader();
    const atmosTex = loader.load("/textures/earth_atmos.jpg");
    atmosTex.colorSpace = THREE.SRGBColorSpace;
    const normalTex = loader.load("/textures/earth_normal.jpg");
    const specTex = loader.load("/textures/earth_specular.jpg");
    const cloudsTex = loader.load("/textures/earth_clouds.png");
    this.disposables.push(atmosTex, normalTex, specTex, cloudsTex);

    const earthGeo = new THREE.SphereGeometry(GLOBE_RADIUS, 64, 64);
    const earthMat = new THREE.MeshPhongMaterial({
      map: atmosTex,
      normalMap: normalTex,
      normalScale: new THREE.Vector2(0.85, 0.85),
      specularMap: specTex,
      specular: new THREE.Color("#2b4c6f"),
      shininess: 18,
    });
    const earthMesh = new THREE.Mesh(earthGeo, earthMat);
    this.earthGroup.add(earthMesh);
    this.disposables.push(earthGeo, earthMat);

    // Subtle holographic lat/lon graticule
    const wireGeo = new THREE.SphereGeometry(GLOBE_RADIUS * 1.003, 24, 16);
    const wireMat = new THREE.MeshBasicMaterial({
      color: "#22d3ee",
      wireframe: true,
      transparent: true,
      opacity: 0.055,
      depthWrite: false,
    });
    this.earthGroup.add(new THREE.Mesh(wireGeo, wireMat));
    this.disposables.push(wireGeo, wireMat);

    // Clouds layer
    const cloudGeo = new THREE.SphereGeometry(GLOBE_RADIUS * 1.014, 48, 48);
    const cloudMat = new THREE.MeshLambertMaterial({
      map: cloudsTex,
      transparent: true,
      opacity: 0.52,
      depthWrite: false,
    });
    this.cloudsMesh = new THREE.Mesh(cloudGeo, cloudMat);
    this.earthGroup.add(this.cloudsMesh);
    this.disposables.push(cloudGeo, cloudMat);

    // Atmospheric Fresnel glow halo (custom GLSL)
    const haloGeo = new THREE.SphereGeometry(GLOBE_RADIUS * 1.14, 48, 48);
    const haloMat = new THREE.ShaderMaterial({
      vertexShader: `
        varying vec3 vNormal;
        void main() {
          vNormal = normalize(normalMatrix * normal);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        varying vec3 vNormal;
        void main() {
          float intensity = pow(0.66 - dot(vNormal, vec3(0.0, 0.0, 1.0)), 3.2);
          gl_FragColor = vec4(0.18, 0.72, 0.98, 1.0) * intensity * 1.2;
        }
      `,
      blending: THREE.AdditiveBlending,
      side: THREE.BackSide,
      transparent: true,
      depthWrite: false,
    });
    this.earthGroup.add(new THREE.Mesh(haloGeo, haloMat));
    this.disposables.push(haloGeo, haloMat);

    this.earthGroup.add(this.markersGroup);
    this.scene.add(this.earthGroup);
  }

  setRegions(regions: GeoRegionRecord[], selectedId: string | null = null): void {
    this.selectedId = selectedId;
    for (const item of this.markerMeshes) {
      item.mesh.geometry.dispose();
      (item.mesh.material as THREE.Material).dispose();
      item.ring.geometry.dispose();
      (item.ring.material as THREE.Material).dispose();
    }
    this.markersGroup.clear();
    this.markerMeshes = [];

    for (const r of regions) {
      const pos = latLonToVector3(r.latitude, r.longitude, GLOBE_RADIUS * 1.018);
      const normal = pos.clone().normalize();
      const isSel = r.id === selectedId;

      // Glowing beacon pin
      const pinGeo = new THREE.SphereGeometry(isSel ? 0.28 : 0.2, 16, 16);
      const pinMat = new THREE.MeshBasicMaterial({
        color: isSel ? "#ffffff" : r.color,
      });
      const pin = new THREE.Mesh(pinGeo, pinMat);
      pin.position.copy(pos);
      pin.userData = { regionId: r.id };
      this.markersGroup.add(pin);

      // Vertical light spire
      const spireGeo = new THREE.CylinderGeometry(0.03, 0.06, isSel ? 1.4 : 0.85, 8);
      const spireMat = new THREE.MeshBasicMaterial({
        color: r.color,
        transparent: true,
        opacity: isSel ? 0.95 : 0.65,
      });
      const spire = new THREE.Mesh(spireGeo, spireMat);
      spire.position.copy(pos).addScaledVector(normal, isSel ? 0.7 : 0.42);
      spire.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), normal);
      this.markersGroup.add(spire);
      this.disposables.push(spireGeo, spireMat);

      // Pulsing ring on surface
      const ringGeo = new THREE.RingGeometry(0.28, 0.42, 24);
      const ringMat = new THREE.MeshBasicMaterial({
        color: r.color,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.8,
        depthWrite: false,
      });
      const ring = new THREE.Mesh(ringGeo, ringMat);
      ring.position.copy(pos).addScaledVector(normal, 0.04);
      ring.lookAt(pos.clone().add(normal));
      this.markersGroup.add(ring);

      this.markerMeshes.push({ mesh: pin, ring, region: r });
    }
  }

  pickRegion(raycaster: THREE.Raycaster): GeoRegionRecord | null {
    const hits = raycaster.intersectObjects(
      this.markerMeshes.map((m) => m.mesh),
      false
    );
    if (hits.length === 0) return null;
    const id = hits[0].object.userData?.regionId as string | undefined;
    return this.markerMeshes.find((m) => m.region.id === id)?.region ?? null;
  }

  getCameraGoalForLatLon(lat: number, lon: number, distance = 24): THREE.Vector3 {
    return latLonToVector3(lat, lon, distance);
  }

  update(dt: number): void {
    this.elapsed += dt;
    this.cloudsMesh.rotation.y += dt * 0.012;

    for (let i = 0; i < this.markerMeshes.length; i++) {
      const m = this.markerMeshes[i];
      const pulse = (this.elapsed * 0.9 + i * 0.37) % 1;
      const isSel = m.region.id === this.selectedId;
      const scale = 1 + pulse * (isSel ? 2.4 : 1.5);
      m.ring.scale.setScalar(scale);
      (m.ring.material as THREE.MeshBasicMaterial).opacity =
        (1 - pulse) * (isSel ? 0.95 : 0.65);
    }
  }

  dispose(): void {
    for (const d of this.disposables) d.dispose();
    for (const item of this.markerMeshes) {
      item.mesh.geometry.dispose();
      (item.mesh.material as THREE.Material).dispose();
      item.ring.geometry.dispose();
      (item.ring.material as THREE.Material).dispose();
    }
  }
}
