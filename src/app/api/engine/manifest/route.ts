import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

export async function GET() {
  return NextResponse.json({
    engine: "UFUQ Engine",
    engineAr: "محرك أُفُق للمحاكاة ثلاثية الأبعاد والإنتاج السينمائي",
    version: "1.0.0",
    schemaVersion: "1.0.0",
    portableBundleExtension: ".ufuq.json",
    supportedAssetFormats: [".glb", ".gltf"],
    supportedCompression: ["KHR_draco_mesh_compression"],
    subsystems: [
      "webgl2-pbr-renderer",
      "skeletal-animation-mixer",
      "morph-target-facial-rig",
      "mechanical-joint-controller",
      "cannon-es-rigid-body-physics",
      "unified-event-bus",
      "web-audio-3d-spatializer",
      "particle-weather-vfx",
      "geospatial-3d-globe",
      "multi-camera-timeline-sequencer",
      "smart-asset-analyzer",
      "ai-cinematic-director",
      "mediarecorder-video-exporter",
    ],
    androidCompanion: {
      ready: true,
      protocol: "REST + JSON (.ufuq.json)",
      endpoints: {
        health: "GET /api/health",
        projects: "GET/POST /api/projects",
        projectDetail: "GET/PATCH/DELETE /api/projects/:id",
        projectExport: "GET /api/projects/:id/export",
        assets: "GET /api/assets",
        assetUpload: "POST /api/assets/upload",
        geoRegions: "GET/POST /api/geo-regions",
        renders: "GET/POST /api/renders",
      },
    },
  });
}
