import { ShaderLib, MeshBasicMaterial } from "three";
const vs = ShaderLib.basic.vertexShader as string;
console.log("basic vertex has <project_vertex>:", vs.includes("#include <project_vertex>"));
console.log("basic vertex has <begin_vertex>  :", vs.includes("#include <begin_vertex>"));
console.log("basic vertex has <beginnormal>   :", vs.includes("#include <beginnormal_vertex>"));
console.log("snippet:", vs.slice(vs.indexOf("#include <project_vertex>") - 90, vs.indexOf("#include <project_vertex>") + 40).replace(/\n/g, "\\n"));
