import { defineConfig, type Plugin } from "vite";
import react from "@vitejs/plugin-react";
import { WebSocketServer, WebSocket } from "ws";

// @ts-expect-error process is a nodejs global
const host = process.env.TAURI_DEV_HOST;

function companionWebSocketPlugin(): Plugin {
  return {
    name: "companion-websocket-relay",
    configureServer(server) {
      // Serve live captured slide frame to iPad / companion devices
      server.middlewares.use(async (req, res, next) => {
        if (req.url && req.url.startsWith("/api/live-slide.jpg")) {
          const fs = await import("fs");
          const path = "/tmp/educast_live_slide.jpg";
          if (fs.existsSync(path)) {
            res.setHeader("Content-Type", "image/jpeg");
            res.setHeader("Cache-Control", "no-cache, no-store, must-revalidate");
            res.setHeader("Access-Control-Allow-Origin", "*");
            fs.createReadStream(path).pipe(res);
            return;
          } else {
            res.statusCode = 404;
            res.end("No slide captured yet");
            return;
          }
        }
        next();
      });

      if (!server.httpServer) return;

      const wss = new WebSocketServer({ noServer: true });
      const rooms = new Map<string, Set<WebSocket>>();

      server.httpServer.on("upgrade", (req, socket, head) => {
        if (req.url && req.url.startsWith("/companion-ws")) {
          // Only accept rooms named by a 128-bit hex pairing secret; no shared default room.
          const session = new URL(req.url, "http://localhost").searchParams.get("session") || "";
          if (!/^[0-9a-f]{32}$/.test(session)) {
            socket.write("HTTP/1.1 403 Forbidden\r\n\r\n");
            socket.destroy();
            return;
          }
          wss.handleUpgrade(req, socket, head, (ws) => {
            wss.emit("connection", ws, req);
          });
        }
      });

      wss.on("connection", (ws, req) => {
        const url = new URL(req.url || "", "http://localhost");
        const session = url.searchParams.get("session")!;

        if (!rooms.has(session)) {
          rooms.set(session, new Set());
        }
        const room = rooms.get(session)!;
        room.add(ws);

        ws.on("message", (raw) => {
          const text = typeof raw === "string" ? raw : raw.toString("utf8");
          for (const peer of room) {
            if (peer !== ws && peer.readyState === WebSocket.OPEN) {
              peer.send(text);
            }
          }
        });

        ws.on("close", () => {
          room.delete(ws);
          if (room.size === 0) {
            rooms.delete(session);
          }
        });
      });
    },
  };
}

// https://vite.dev/config/
export default defineConfig(async () => ({
  plugins: [react(), companionWebSocketPlugin()],

  // Vite options tailored for Tauri development and only applied in `tauri dev` or `tauri build`
  //
  // 1. prevent Vite from obscuring rust errors
  clearScreen: false,
  // 2. tauri expects a fixed port, fail if that port is not available
  server: {
    port: 1420,
    strictPort: true,
    host: host || "0.0.0.0",
    hmr: host
      ? {
          protocol: "ws",
          host,
          port: 1421,
        }
      : undefined,
    watch: {
      // 3. tell Vite to ignore watching `src-tauri`
      ignored: ["**/src-tauri/**"],
    },
  },
}));
