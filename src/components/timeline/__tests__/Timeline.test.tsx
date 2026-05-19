import { describe, it, expect, beforeEach } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import Timeline from "../Timeline";
import { useRecording } from "../../../store/useRecording";

beforeEach(() => {
  useRecording.setState({
    state: "idle",
    elapsedMs: 0,
    sessionId: null,
    chapters: [],
    activeLayout: 1,
  });
});

describe("Timeline", () => {
  it("shows the hotkey hint when there are no chapters", () => {
    render(<Timeline />);
    expect(screen.getByText(/Press/i)).toBeInTheDocument();
  });

  it("renders chapter items when chapters exist", () => {
    useRecording.setState({
      chapters: [
        { id: "1", timestamp: 5000, label: "Chapter One" },
        { id: "2", timestamp: 15000, label: "Chapter Two" },
      ],
    });
    render(<Timeline />);
    expect(screen.getAllByText("Chapter One")[0]).toBeInTheDocument();
    expect(screen.getAllByText("Chapter Two")[0]).toBeInTheDocument();
  });

  it("renders formatted elapsed time", () => {
    useRecording.setState({ elapsedMs: 65_000 });
    render(<Timeline />);
    expect(screen.getByText("00:01:05")).toBeInTheDocument();
  });

  it("delete button removes chapter from store", async () => {
    const user = userEvent.setup();
    useRecording.setState({
      chapters: [{ id: "del-me", timestamp: 1000, label: "Delete Me" }],
    });
    render(<Timeline />);
    const deleteBtn = screen.getByRole("button", { name: /Delete chapter: Delete Me/i });
    await user.click(deleteBtn);
    expect(useRecording.getState().chapters).toHaveLength(0);
  });

  it("click on chapter label enters edit mode", async () => {
    const user = userEvent.setup();
    useRecording.setState({
      chapters: [{ id: "e1", timestamp: 2000, label: "Edit Me" }],
    });
    render(<Timeline />);
    await user.click(screen.getAllByText("Edit Me")[0]);
    expect(screen.getByRole("textbox")).toBeInTheDocument();
  });
});
