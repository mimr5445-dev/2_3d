export type MobileRoute =
  | { name: "hub" }
  | { name: "updates" }
  | { name: "studio"; id: string; view: "scene" | "globe" };

export function parseMobileRoute(hash = window.location.hash): MobileRoute {
  const raw = hash.replace(/^#/, "") || "/";
  const [path = "/", query = ""] = raw.split("?", 2);
  const params = new URLSearchParams(query);
  const match = path.match(/^\/studio\/([^/]+)\/?$/);
  if (match) {
    return {
      name: "studio",
      id: decodeURIComponent(match[1]),
      view: params.get("view") === "globe" ? "globe" : "scene",
    };
  }
  if (path === "/studio" || path === "/studio/") {
    return { name: "studio", id: "", view: "scene" };
  }
  if (path === "/updates" || path === "/updates/") {
    return { name: "updates" };
  }
  return { name: "hub" };
}

export function mobileRouteKey(route: MobileRoute): string {
  if (route.name === "studio") return `studio:${route.id}:${route.view}`;
  return route.name === "updates" ? "updates" : "hub";
}
