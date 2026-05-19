/**
 * E2E tests: captions and teleprompter
 * Covers PRD Section 8 — caption toggle, teleprompter overlay visibility.
 */
describe("Captions & Teleprompter", () => {
  before(async () => {
    await $("header").waitForExist({ timeout: 10_000 });
  });

  it("captions button toggles On/Off state", async () => {
    const captionsBtn = await $('button[aria-pressed][aria-label*="apti"]');
    // Should start Off
    const offText = await captionsBtn.$("span.text-xs");
    await expect(offText).toHaveText("Off");

    await captionsBtn.click();
    await browser.pause(300);

    const onText = await captionsBtn.$("span.text-xs");
    await expect(onText).toHaveText("On");

    // Turn off again
    await captionsBtn.click();
  });

  it("T hotkey toggles teleprompter visibility", async () => {
    // Teleprompter should not be visible initially
    const overlay = await $("div[aria-label='Teleprompter script']");
    expect(await overlay.isExisting()).toBe(false);

    // Press T to open
    await browser.keys(["t"]);
    await browser.pause(300);
    await expect(await $("div[aria-label='Teleprompter script']")).toExist();

    // Press T again to close
    await browser.keys(["t"]);
    await browser.pause(300);
    expect(await $("div[aria-label='Teleprompter script']").isExisting()).toBe(false);
  });

  it("opening Teleprompter panel shows script textarea", async () => {
    const tpBtn = await $('button[aria-pressed][aria-label*="elep"]');
    if (!(await tpBtn.isExisting())) {
      // Open via sidebar nav
      await $("button=Teleprompter").click();
    }
    const textarea = await $("textarea[placeholder*='script']");
    await expect(textarea).toExist();
  });
});
