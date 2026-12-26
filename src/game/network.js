/**
 * Multiplayer-Ready Transport Architecture
 * ----------------------------------------
 * Decouples race session state & opponent sync from the rendering engine.
 * Currently runs 100% offline using LocalAITransport. To enable real online
 * multiplayer later, connect WebSocketRaceTransport to a Node.js / WS server
 * speaking the packet schema below without rewriting GameEngine or UI.
 *
 * Packet Schema (JSON / binary-packable):
 *   - race:init    { sessionId, trackId, laps, seed, racers: [{ id, name, carId, paintId, isAI }] }
 *   - race:state   { tick, s, d, speedMs, yaw, isNitro, isBraking, lap, finished, finishTimeMs }
 *   - race:start   { startTimestamp }
 *   - race:finish  { racerId, finishTimeMs, position }
 */

export const PACKET_TYPES = {
  INIT: 'race:init',
  STATE: 'race:state',
  START: 'race:start',
  FINISH: 'race:finish'
};

/**
 * Base transport interface implemented by local offline AI and future online WS servers.
 */
export class RaceTransport {
  constructor() {
    this.listeners = new Map();
    this.isOffline = true;
  }

  on(eventType, handler) {
    if (!this.listeners.has(eventType)) this.listeners.set(eventType, new Set());
    this.listeners.get(eventType).add(handler);
  }

  emit(eventType, payload) {
    const handlers = this.listeners.get(eventType);
    if (!handlers) return;
    for (const h of handlers) h(payload);
  }

  connect() {
    return Promise.resolve(true);
  }

  disconnect() {}

  sendPlayerState(_snapshot) {}

  sendFinish(_result) {}
}

/**
 * Offline local transport used by Race Against AI mode.
 * Zero network calls, instant startup, works cleanly inside the Android APK offline.
 */
export class LocalAITransport extends RaceTransport {
  constructor(sessionConfig) {
    super();
    this.sessionConfig = sessionConfig;
    this.isOffline = true;
    this.tick = 0;
  }

  connect() {
    this.tick = 0;
    this.emit(PACKET_TYPES.INIT, {
      sessionId: `local-${Date.now()}`,
      mode: 'ai_offline',
      ...this.sessionConfig
    });
    return Promise.resolve(true);
  }

  sendPlayerState(snapshot) {
    this.tick++;
    // In offline mode, snapshots stay local (available for replay/telemetry hooks)
    return { tick: this.tick, ...snapshot };
  }

  sendFinish(result) {
    this.emit(PACKET_TYPES.FINISH, result);
  }
}

/**
 * Reference WebSocket transport adapter ready for future online multiplayer servers.
 * Usage: const transport = new WebSocketRaceTransport('wss://your-server/ws/race');
 */
export class WebSocketRaceTransport extends RaceTransport {
  constructor(serverUrl) {
    super();
    this.serverUrl = serverUrl;
    this.socket = null;
    this.isOffline = false;
    this.lastSendTime = 0;
    this.sendIntervalMs = 50; // 20 Hz state sync
  }

  connect(joinPayload = {}) {
    return new Promise((resolve, reject) => {
      try {
        this.socket = new WebSocket(this.serverUrl);
        this.socket.onopen = () => {
          this.socket.send(JSON.stringify({ type: 'room:join', payload: joinPayload }));
          resolve(true);
        };
        this.socket.onmessage = (evt) => {
          try {
            const msg = JSON.parse(evt.data);
            if (msg?.type) this.emit(msg.type, msg.payload);
          } catch {
            // Ignore malformed packets
          }
        };
        this.socket.onerror = (err) => reject(err);
        this.socket.onclose = () => this.emit('disconnect', {});
      } catch (err) {
        reject(err);
      }
    });
  }

  sendPlayerState(snapshot) {
    if (!this.socket || this.socket.readyState !== WebSocket.OPEN) return;
    const now = performance.now();
    if (now - this.lastSendTime < this.sendIntervalMs) return;
    this.lastSendTime = now;
    this.socket.send(JSON.stringify({ type: PACKET_TYPES.STATE, payload: snapshot }));
  }

  sendFinish(result) {
    if (!this.socket || this.socket.readyState !== WebSocket.OPEN) return;
    this.socket.send(JSON.stringify({ type: PACKET_TYPES.FINISH, payload: result }));
  }

  disconnect() {
    if (this.socket) {
      this.socket.close();
      this.socket = null;
    }
  }
}

/**
 * Smoothly interpolates remote or AI snapshot positions for glitch-free rendering.
 */
export function interpolateRacerSnapshot(current, target, alpha) {
  const t = Math.max(0, Math.min(1, alpha));
  return {
    s: current.s + (target.s - current.s) * t,
    d: current.d + (target.d - current.d) * t,
    speedMs: current.speedMs + (target.speedMs - current.speedMs) * t,
    yaw: current.yaw + (target.yaw - current.yaw) * t
  };
}
