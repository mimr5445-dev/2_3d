import type { EngineEventPayload } from "./types";

type Listener = (event: EngineEventPayload) => void;

/**
 * Unified Event Bus connecting Animation, Physics, VFX, 3D Spatial Audio,
 * Camera System, and Timeline Sequencer on one synchronized simulation clock.
 */
export class UfuqEventBus {
  private listeners = new Map<string, Set<Listener>>();
  private wildcard = new Set<Listener>();
  private recentLog: EngineEventPayload[] = [];
  private maxLog = 40;

  on(type: EngineEventPayload["type"] | "*", fn: Listener): () => void {
    if (type === "*") {
      this.wildcard.add(fn);
      return () => this.wildcard.delete(fn);
    }
    let set = this.listeners.get(type);
    if (!set) {
      set = new Set();
      this.listeners.set(type, set);
    }
    set.add(fn);
    return () => set?.delete(fn);
  }

  emit(event: EngineEventPayload): void {
    if (
      event.type !== "timeline:tick" &&
      event.type !== "telemetry:update"
    ) {
      this.recentLog.unshift(event);
      if (this.recentLog.length > this.maxLog) {
        this.recentLog.length = this.maxLog;
      }
    }
    const set = this.listeners.get(event.type);
    if (set) {
      for (const fn of set) fn(event);
    }
    for (const fn of this.wildcard) fn(event);
  }

  getRecentLog(): EngineEventPayload[] {
    return this.recentLog;
  }

  clear(): void {
    this.listeners.clear();
    this.wildcard.clear();
    this.recentLog = [];
  }
}
