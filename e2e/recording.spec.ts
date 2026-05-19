/**
 * E2E tests: core recording flow
 * Covers PRD Section 5 — start, pause, resume, stop, chapter markers.
 */
describe("Recording flow", () => {
  before(async () => {
    // Wait for the app shell to be ready
    await $("header").waitForExist({ timeout: 10_000 });
  });

  it("renders the toolbar with Record button", async () => {
    const btn = await $('button[aria-label="Start recording"]');
    await expect(btn).toExist();
    await expect(btn).toBeDisplayed();
  });

  it("starts recording on button click and shows elapsed timer", async () => {
    const recordBtn = await $('button[aria-label="Start recording"]');
    await recordBtn.click();

    // Timer should appear (non-zero elapsed shown in toolbar)
    const timer = await $("header span.tabular-nums");
    await timer.waitForExist({ timeout: 3000 });
    await expect(timer).toBeDisplayed();

    // Pause button should now exist
    await expect(await $('button[aria-label="Pause recording"]')).toExist();
  });

  it("pauses recording and changes button label to Resume", async () => {
    const pauseBtn = await $('button[aria-label="Pause recording"]');
    await pauseBtn.click();
    await expect(await $('button[aria-label="Resume recording"]')).toExist();
  });

  it("resumes recording from paused state", async () => {
    const resumeBtn = await $('button[aria-label="Resume recording"]');
    await resumeBtn.click();
    await expect(await $('button[aria-label="Pause recording"]')).toExist();
  });

  it("stops recording and returns to idle state", async () => {
    const stopBtn = await $('button[aria-label="Stop recording"]');
    await stopBtn.click();

    // Should return to the initial Record button
    const recordBtn = await $('button[aria-label="Start recording"]');
    await recordBtn.waitForExist({ timeout: 3000 });
    await expect(recordBtn).toBeDisplayed();
  });

  it("M hotkey adds a chapter marker while recording", async () => {
    // Start a new recording
    const recordBtn = await $('button[aria-label="Start recording"]');
    await recordBtn.click();

    // Press M to add a chapter marker
    await browser.keys(["m"]);
    await browser.pause(200);

    // Chapter list should have one item
    const timelineItems = await $$("[aria-label^='Delete chapter']");
    await expect(timelineItems.length).toBeGreaterThanOrEqual(1);

    // Stop recording
    await $('button[aria-label="Stop recording"]').then((b) => b.click());
  });
});
