import { readFileSync } from "node:fs";
import { parseGlbBuffer, detectJointsFromNodeNames } from "../src/engine/assetAnalyzer.js";

/**
 * Run the app's own analyzer over an asset file and print the AssetAnalysis JSON,
 * so preset metadata is *measured* instead of hand-typed.
 *   npx tsx tools/analyze-asset.mts public/models/prisma-hero.glb
 */
const target = process.argv[2];
if (!target) {
  console.error("usage: npx tsx tools/analyze-asset.mts <file.glb|file.gltf>");
  process.exit(1);
}

const buf = readFileSync(target);
const bytes = new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength);
const analysis = parseGlbBuffer(bytes, target.split("/").pop() ?? "asset");
console.log(JSON.stringify(analysis, null, 2));

// joint suggestions the engine would auto-bind for this rig
const nodeNames = analysis.sampleNodes;
const suggestions = detectJointsFromNodeNames(nodeNames);
console.log(`\nauto-detected joints from sampleNodes(${nodeNames.length}): ${suggestions.length}`);
console.log(JSON.stringify(suggestions, null, 2).slice(0, 1200));
