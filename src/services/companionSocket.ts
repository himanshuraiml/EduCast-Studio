import type {
  CompanionInboundMessage,
  CompanionOutboundMessage,
} from "../types/companion";

const CHANNEL_PREFIX = "educast-companion-";

export class CompanionTransport {
  private channel: BroadcastChannel | null = null;
  private ws: WebSocket | null = null;
  private sessionId: string;
  private onInboundCb: ((msg: CompanionInboundMessage) => void) | null = null;
  private onOutboundCb: ((msg: CompanionOutboundMessage) => void) | null = null;
  private onConnectedCb: (() => void) | null = null;
  private isDestroyed = false;
  private reconnectTimer: any = null;
  private messageQueue: any[] = [];
  private processedIds = new Set<string>();

  constructor(sessionId: string) {
    this.sessionId = sessionId;

    // 1. Local window / tab BroadcastChannel
    if (typeof BroadcastChannel !== "undefined") {
      this.channel = new BroadcastChannel(`${CHANNEL_PREFIX}${sessionId}`);
      this.channel.onmessage = (event) => {
        if (this.isDestroyed || !event.data) return;
        this.handleMessage(event.data);
      };
    }

    // 2. Real-time network WebSocket (cross-device: iPad <-> Desktop)
    this.connectWebSocket();
  }

  private connectWebSocket() {
    if (this.isDestroyed || typeof window === "undefined") return;

    try {
      const loc = window.location;
      const wsProtocol = loc.protocol === "https:" ? "wss:" : "ws:";
      const host = loc.host || "localhost:1420";
      const wsUrl = `${wsProtocol}//${host}/companion-ws?session=${encodeURIComponent(this.sessionId)}`;

      const ws = new WebSocket(wsUrl);
      this.ws = ws;

      ws.onopen = () => {
        if (this.isDestroyed) return;
        // Flush any queued messages that were sent while connecting
        while (this.messageQueue.length > 0) {
          const item = this.messageQueue.shift();
          try {
            ws.send(JSON.stringify(item));
          } catch (_) {}
        }
        if (this.onConnectedCb) {
          this.onConnectedCb();
        }
      };

      ws.onmessage = async (event) => {
        if (this.isDestroyed || !event.data) return;
        try {
          let text = event.data;
          if (typeof Blob !== "undefined" && text instanceof Blob) {
            text = await text.text();
          } else if (typeof text !== "string") {
            text = String(text);
          }
          const parsed = JSON.parse(text);
          this.handleMessage(parsed);
        } catch (_) {}
      };

      ws.onclose = () => {
        if (!this.isDestroyed) {
          this.reconnectTimer = setTimeout(() => this.connectWebSocket(), 1500);
        }
      };

      ws.onerror = () => {
        try {
          ws.close();
        } catch (_) {}
      };
    } catch (_) {}
  }

  private handleMessage(data: any) {
    if (!data || !data._dir || !data.payload) return;

    // Deduplicate messages received across both WebSocket and BroadcastChannel
    const msgId = data._id;
    if (msgId) {
      if (this.processedIds.has(msgId)) return;
      this.processedIds.add(msgId);
      if (this.processedIds.size > 200) {
        const first = this.processedIds.values().next().value;
        if (first) this.processedIds.delete(first);
      }
    }

    if (data._dir === "to_desktop" && this.onInboundCb) {
      this.onInboundCb(data.payload);
    } else if (data._dir === "to_tablet" && this.onOutboundCb) {
      this.onOutboundCb(data.payload);
    }
  }

  public getSessionId(): string {
    return this.sessionId;
  }

  public setOnInbound(cb: (msg: CompanionInboundMessage) => void) {
    this.onInboundCb = cb;
  }

  public setOnOutbound(cb: (msg: CompanionOutboundMessage) => void) {
    this.onOutboundCb = cb;
  }

  public setOnConnected(cb: () => void) {
    this.onConnectedCb = cb;
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      cb();
    }
  }

  public sendToDesktop(msg: CompanionInboundMessage) {
    const envelope = {
      _id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      _dir: "to_desktop",
      payload: msg,
    };
    this.broadcast(envelope);
  }

  public sendToTablet(msg: CompanionOutboundMessage) {
    const envelope = {
      _id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      _dir: "to_tablet",
      payload: msg,
    };
    this.broadcast(envelope);
  }

  private broadcast(envelope: any) {
    if (this.isDestroyed) return;

    // Send via BroadcastChannel (local process/tab)
    if (this.channel) {
      try {
        this.channel.postMessage(envelope);
      } catch (_) {}
    }

    // Send via network WebSocket (cross-device: iPad to Mac)
    if (this.ws) {
      if (this.ws.readyState === WebSocket.OPEN) {
        try {
          this.ws.send(JSON.stringify(envelope));
        } catch (_) {}
      } else if (this.ws.readyState === WebSocket.CONNECTING) {
        this.messageQueue.push(envelope);
      }
    }
  }

  public destroy() {
    this.isDestroyed = true;
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    if (this.channel) {
      this.channel.close();
      this.channel = null;
    }
    if (this.ws) {
      try {
        this.ws.close();
      } catch (_) {}
      this.ws = null;
    }
  }
}
