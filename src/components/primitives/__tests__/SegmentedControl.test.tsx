import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import SegmentedControl from "../SegmentedControl";

function Harness() {
  const [value, setValue] = useState<"quick" | "refine">("quick");
  return (
    <SegmentedControl
      ariaLabel="Editing mode"
      value={value}
      onChange={setValue}
      options={[
        { value: "quick", label: "Quick" },
        { value: "refine", label: "Refine" },
      ]}
    />
  );
}

describe("SegmentedControl", () => {
  it("has radiogroup role for accessibility", () => {
    render(<Harness />);
    expect(screen.getByRole("radiogroup", { name: "Editing mode" })).toBeInTheDocument();
  });

  it("renders one radio per option", () => {
    render(<Harness />);
    expect(screen.getAllByRole("radio")).toHaveLength(2);
  });

  it("marks the initial value as checked", () => {
    render(<Harness />);
    expect(screen.getByRole("radio", { name: "Quick" })).toHaveAttribute("aria-checked", "true");
    expect(screen.getByRole("radio", { name: "Refine" })).toHaveAttribute("aria-checked", "false");
  });

  it("clicking an option flips aria-checked", async () => {
    const user = userEvent.setup();
    render(<Harness />);
    await user.click(screen.getByRole("radio", { name: "Refine" }));
    expect(screen.getByRole("radio", { name: "Refine" })).toHaveAttribute("aria-checked", "true");
    expect(screen.getByRole("radio", { name: "Quick" })).toHaveAttribute("aria-checked", "false");
  });
});
