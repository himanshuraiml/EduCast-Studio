/**
 * E2E tests: layout switching
 * Covers PRD Section 6 — all 5 layouts, hotkeys 1-5, persistence.
 */
describe("Layout switching", () => {
  before(async () => {
    await $("header").waitForExist({ timeout: 10_000 });
  });

  const layouts = [
    { id: 1, name: "Picture-in-Picture" },
    { id: 2, name: "Side-by-Side" },
    { id: 3, name: "Spotlight" },
    { id: 4, name: "Slides Focus" },
    { id: 5, name: "Webcam Only" },
    { id: 6, name: "Whiteboard" },
  ];

  it("renders all 6 layout buttons in the switcher", async () => {
    const buttons = await $$('[role="radiogroup"] [role="radio"]');
    expect(buttons).toHaveLength(6);
  });

  it("layout 1 is active by default", async () => {
    const btn1 = await $('[role="radio"][aria-label^="Layout 1"]');
    await expect(btn1).toHaveAttribute("aria-checked", "true");
  });

  layouts.forEach(({ id, name }) => {
    it(`clicking layout ${id} (${name}) marks it as active`, async () => {
      const btn = await $(`[role="radio"][aria-label^="Layout ${id}"]`);
      await btn.click();

      // Framer Motion transition should complete within 300 ms (PRD spec)
      await browser.pause(350);

      await expect(btn).toHaveAttribute("aria-checked", "true");

      // All other buttons should be unchecked
      for (const { id: otherId } of layouts.filter((l) => l.id !== id)) {
        const other = await $(`[role="radio"][aria-label^="Layout ${otherId}"]`);
        await expect(other).toHaveAttribute("aria-checked", "false");
      }
    });
  });

  it("number hotkeys 1–5 switch the active layout", async () => {
    for (const { id } of layouts) {
      await browser.keys([String(id)]);
      await browser.pause(350);
      const btn = await $(`[role="radio"][aria-label^="Layout ${id}"]`);
      await expect(btn).toHaveAttribute("aria-checked", "true");
    }
  });

  it("layout selection persists after app reload", async () => {
    // Switch to layout 3
    const btn3 = await $('[role="radio"][aria-label^="Layout 3"]');
    await btn3.click();
    await browser.pause(200);

    // Reload the webview
    await browser.refresh();
    await $("header").waitForExist({ timeout: 10_000 });

    // Layout 3 should still be active (restored from tauri-plugin-store)
    const restored = await $('[role="radio"][aria-label^="Layout 3"]');
    await expect(restored).toHaveAttribute("aria-checked", "true");

    // Reset to layout 1 for other tests
    await $('[role="radio"][aria-label^="Layout 1"]').then((b) => b.click());
  });
});
