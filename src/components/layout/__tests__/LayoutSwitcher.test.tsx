import { describe, it, expect, beforeEach } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import LayoutSwitcher from "../LayoutSwitcher";
import { useLayout } from "../../../store/useLayout";

beforeEach(() => {
  useLayout.setState({ activeLayout: 1 });
});

describe("LayoutSwitcher", () => {
  it("renders 5 layout buttons", () => {
    render(<LayoutSwitcher />);
    const buttons = screen.getAllByRole("radio");
    expect(buttons).toHaveLength(5);
  });

  it("marks layout 1 as checked by default", () => {
    render(<LayoutSwitcher />);
    const btn1 = screen.getByRole("radio", { name: /Layout 1/i });
    expect(btn1).toHaveAttribute("aria-checked", "true");
  });

  it("clicking layout 3 updates the store", async () => {
    const user = userEvent.setup();
    render(<LayoutSwitcher />);
    const btn3 = screen.getByRole("radio", { name: /Layout 3/i });
    await user.click(btn3);
    expect(useLayout.getState().activeLayout).toBe(3);
  });

  it("active button gets aria-checked=true", async () => {
    const user = userEvent.setup();
    render(<LayoutSwitcher />);
    await user.click(screen.getByRole("radio", { name: /Layout 2/i }));
    expect(screen.getByRole("radio", { name: /Layout 2/i })).toHaveAttribute("aria-checked", "true");
    expect(screen.getByRole("radio", { name: /Layout 1/i })).toHaveAttribute("aria-checked", "false");
  });

  it("has radiogroup role for accessibility", () => {
    render(<LayoutSwitcher />);
    expect(screen.getByRole("radiogroup")).toBeInTheDocument();
  });
});
