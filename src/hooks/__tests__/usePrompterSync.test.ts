import { describe, it, expect, vi, beforeEach } from "vitest";
import { renderHook } from "@testing-library/react";

vi.mock("../../services/ipc", () => ({
  ipcEmitTo: vi.fn().mockResolvedValue(undefined),
  ipcEmit: vi.fn().mockResolvedValue(undefined),
  ipcListen: vi.fn().mockResolvedValue(() => {}),
}));
vi.mock("../../services/nativeDevices", () => ({
  openPrompterWindow: vi.fn().mockResolvedValue(undefined),
  closePrompterWindow: vi.fn().mockResolvedValue(undefined),
  setPrompterVisible: vi.fn().mockResolvedValue(undefined),
  setPrompterText: vi.fn().mockResolvedValue(undefined),
}));

import { ipcEmitTo, ipcListen } from "../../services/ipc";
import * as native from "../../services/nativeDevices";
import { usePrompterSync } from "../usePrompterSync";
import { usePrompterWindow } from "../../store/usePrompterWindow";
import { useCaptions } from "../../store/useCaptions";

const emitTo = ipcEmitTo as unknown as ReturnType<typeof vi.fn>;
const listen = ipcListen as unknown as ReturnType<typeof vi.fn>;
const n = native as unknown as Record<string, ReturnType<typeof vi.fn>>;

describe("usePrompterWindow + usePrompterSync", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    usePrompterWindow.setState({ open: false, mode: null });
    useCaptions.setState({ scriptText: "" });
  });

  it("toggle opens then closes the prompter window", async () => {
    await usePrompterWindow.getState().toggle();
    expect(n.openPrompterWindow).toHaveBeenCalled();
    expect(usePrompterWindow.getState()).toMatchObject({ open: true, mode: "window" });
    await usePrompterWindow.getState().toggle();
    expect(n.closePrompterWindow).toHaveBeenCalled();
    expect(usePrompterWindow.getState().open).toBe(false);
  });

  it("falls back to the native strip when the window cannot open", async () => {
    n.openPrompterWindow.mockRejectedValueOnce("no window");
    await usePrompterWindow.getState().toggle();
    expect(usePrompterWindow.getState().mode).toBe("native");
    expect(n.setPrompterVisible).toHaveBeenCalledWith(true);
  });

  it("emits the full state to the prompter window on open and diffs afterwards", async () => {
    renderHook(() => usePrompterSync());
    useCaptions.setState({ scriptText: "hello" });
    expect(emitTo).not.toHaveBeenCalled(); // closed: nothing sent

    await usePrompterWindow.getState().toggle();
    expect(emitTo).toHaveBeenCalledWith(
      "prompter",
      "prompter://state",
      expect.objectContaining({ scriptText: "hello" })
    );

    emitTo.mockClear();
    useCaptions.setState({ scriptText: "hello world" });
    expect(emitTo).toHaveBeenCalledWith("prompter", "prompter://state", { scriptText: "hello world" });
  });

  it("resends everything when the window reports ready", async () => {
    renderHook(() => usePrompterSync());
    await usePrompterWindow.getState().toggle();
    emitTo.mockClear();
    const readyHandler = listen.mock.calls.find((c) => c[0] === "prompter://ready")![1];
    readyHandler();
    expect(emitTo).toHaveBeenCalledWith("prompter", "prompter://state", expect.objectContaining({ teleprompter: expect.any(Object) }));
  });

  it("marks the prompter closed when the window reports prompter://closed", async () => {
    renderHook(() => usePrompterSync());
    await usePrompterWindow.getState().toggle();
    const closedHandler = listen.mock.calls.find((c) => c[0] === "prompter://closed")![1];
    closedHandler();
    expect(usePrompterWindow.getState().open).toBe(false);
  });
});
