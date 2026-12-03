import { describe, it, expect, beforeEach, vi } from "vitest";
import { useCompanionBridge } from "../useCompanionBridge";
import { useDrawing } from "../useDrawing";
import { useLayout } from "../useLayout";
import { generateQRCodeMatrix } from "../../utils/qrCode";
import { CompanionTransport } from "../../services/companionSocket";

describe("useCompanionBridge and Tablet Deck protocol", () => {
  beforeEach(() => {
    useCompanionBridge.setState({
      sessionId: "TEST-SESSION",
      isConnected: false,
      connectedDeviceName: null,
      latencyMs: 0,
      modalOpen: false,
      laserPoint: null,
      transport: null,
    });
    useDrawing.setState({
      enabled: false,
      tool: "pen",
      color: "#ffffff",
      strokeWidth: 4,
      strokes: [],
      currentStroke: null,
    });
    useLayout.setState({
      activeLayout: 1,
    });
  });

  it("handles pairing modal open/close and session ID", () => {
    expect(useCompanionBridge.getState().modalOpen).toBe(false);
    useCompanionBridge.getState().setModalOpen(true);
    expect(useCompanionBridge.getState().modalOpen).toBe(true);
    useCompanionBridge.getState().setSessionId("ROOM-42");
    expect(useCompanionBridge.getState().sessionId).toBe("ROOM-42");
  });

  it("generates valid QR matrix from pairing URL", () => {
    const url = "http://localhost:1420/#/companion?session=ROOM-42";
    const matrix = generateQRCodeMatrix(url);
    expect(matrix.length).toBeGreaterThan(20);
    expect(matrix[0].length).toBe(matrix.length);
    // Finder patterns at top-left should be dark
    expect(matrix[0][0]).toBe(true);
    expect(matrix[0][6]).toBe(true);
    expect(matrix[6][0]).toBe(true);
  });

  it("processes inbound stroke commands from tablet transport", async () => {
    const nextSlideMock = vi.fn();
    const prevSlideMock = vi.fn();
    const cleanupDesktop = useCompanionBridge.getState().initDesktopBridge(nextSlideMock, prevSlideMock);

    // Create a tablet client transport
    const tabletTransport = new CompanionTransport("TEST-SESSION");

    // 1. Tablet connects
    tabletTransport.sendToDesktop({
      type: "CONNECT_REQUEST",
      deviceName: "iPad Pro (M2)",
    });
    await new Promise((r) => setTimeout(r, 20));

    expect(useCompanionBridge.getState().isConnected).toBe(true);
    expect(useCompanionBridge.getState().connectedDeviceName).toBe("iPad Pro (M2)");

    // 2. Tablet draws stroke
    tabletTransport.sendToDesktop({
      type: "STROKE_START",
      point: { x: 0.2, y: 0.3, pressure: 0.8 },
      color: "#facc15",
      width: 6,
      tool: "pen",
    });
    await new Promise((r) => setTimeout(r, 20));

    expect(useDrawing.getState().enabled).toBe(true);
    expect(useDrawing.getState().color).toBe("#facc15");
    expect(useDrawing.getState().currentStroke).not.toBeNull();
    expect(useDrawing.getState().currentStroke?.points).toHaveLength(1);

    // 3. Tablet streams stroke points
    tabletTransport.sendToDesktop({
      type: "STROKE_POINTS",
      points: [
        { x: 0.22, y: 0.32, pressure: 0.85 },
        { x: 0.25, y: 0.35, pressure: 0.9 },
      ],
    });
    await new Promise((r) => setTimeout(r, 20));
    expect(useDrawing.getState().currentStroke?.points).toHaveLength(3);

    // 4. Tablet ends stroke
    tabletTransport.sendToDesktop({ type: "STROKE_END" });
    await new Promise((r) => setTimeout(r, 20));
    expect(useDrawing.getState().currentStroke).toBeNull();
    expect(useDrawing.getState().strokes).toHaveLength(1);

    // 5. Tablet commands layout switch
    tabletTransport.sendToDesktop({ type: "LAYOUT_SELECT", layoutId: 6 });
    await new Promise((r) => setTimeout(r, 20));
    expect(useLayout.getState().activeLayout).toBe(6);

    // 6. Tablet commands slide navigation
    tabletTransport.sendToDesktop({ type: "SLIDE_NAV", dir: "next" });
    await new Promise((r) => setTimeout(r, 20));
    expect(nextSlideMock).toHaveBeenCalledTimes(1);

    tabletTransport.sendToDesktop({ type: "SLIDE_NAV", dir: "prev" });
    await new Promise((r) => setTimeout(r, 20));
    expect(prevSlideMock).toHaveBeenCalledTimes(1);

    // 7. Tablet moves laser pointer
    tabletTransport.sendToDesktop({ type: "LASER_MOVE", point: { x: 0.5, y: 0.5 } });
    await new Promise((r) => setTimeout(r, 20));
    expect(useCompanionBridge.getState().laserPoint).toEqual({ x: 0.5, y: 0.5 });

    tabletTransport.destroy();
    cleanupDesktop();
  });
});
