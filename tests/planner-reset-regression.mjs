import { pathToFileURL } from "node:url";
import { chromiumLaunchOptions } from "./playwright-launch-options.mjs";

const playwrightSpecifier = process.env.PLAYWRIGHT_IMPORT_PATH
  ? pathToFileURL(process.env.PLAYWRIGHT_IMPORT_PATH).href
  : "playwright";
const { chromium } = await import(playwrightSpecifier);

const defaultUrl = "http://127.0.0.1:4173/archive/garden-planner-v4.html";
const url = process.env.PLANNER_URL || process.argv[2] || defaultUrl;

async function run() {
  const browser = await chromium.launch(chromiumLaunchOptions({ headless: true }));
  const page = await browser.newPage({ viewport: { width: 1440, height: 1100 } });
  const errors = [];

  page.on("pageerror", (err) => {
    errors.push(`pageerror: ${err.message}`);
  });
  // Google Fonts are allowed to fail offline (graceful degradation); every other error stays fatal.
  const isIgnorableFontError = (msg) =>
    /^https:\/\/fonts\.(googleapis|gstatic)\.com\//.test(msg.location()?.url ?? "");
  page.on("console", (msg) => {
    if (msg.type() === "error" && !isIgnorableFontError(msg)) {
      errors.push(`console: ${msg.text()}`);
    }
  });

  await page.goto(url, { waitUntil: "networkidle" });

  const before = await page.evaluate(() => ({
    bedW: document.getElementById("bedW")?.value,
    bedH: document.getElementById("bedH")?.value,
  }));

  await page.click("#openManagePanel");
  await page.click("#menuResetBed");
  await page.waitForTimeout(250);

  const after = await page.evaluate(() => ({
    bedW: document.getElementById("bedW")?.value,
    bedH: document.getElementById("bedH")?.value,
    cellCount: document.querySelectorAll(".bc[data-cell-id]").length,
  }));

  // Exercise real share parsing with a nonstandard quality and a valid one.
  const fragment = await page.evaluate(() => {
    const workspace = createMinimalWorkspace();
    workspace.harvests = ['fair', 'unknown " grade'].map((quality, i) => ({
      id: String(i), crop: 'tom', date: '2026-08-01', amount: 1, unit: 'lb', cellId: 'r0c0', quality,
    }));
    return encodeURIComponent(JSON.stringify(workspace));
  });
  await page.goto(url + '#bed=' + fragment);
  await page.reload({ waitUntil: 'networkidle' });
  const qualities = await page.evaluate(() => {
    renderHarvestTab();
    return Array.from(document.querySelectorAll('#rpaneHarvest .harvest-quality'),
      el => [el.className, el.textContent, el.attributes.length]);
  });
  await browser.close();
  if (qualities.length !== 2 || !['fair', 'good'].every(grade =>
    qualities.some(([cls, text, count]) => cls === 'harvest-quality harvest-quality-' + grade &&
      text === grade && count === 1))) {
    throw new Error('Unexpected harvest rendering: ' + JSON.stringify(qualities));
  }

  if (errors.length) {
    throw new Error(`Browser errors detected:\n${errors.join("\n")}`);
  }

  if (before.bedW !== "8" || before.bedH !== "4") {
    throw new Error(`Unexpected starting bed size: ${before.bedW}x${before.bedH}`);
  }

  if (after.bedW !== "4" || after.bedH !== "8") {
    throw new Error(`Reset did not restore 4x8: ${after.bedW}x${after.bedH}`);
  }

  if (after.cellCount !== 32) {
    throw new Error(`Unexpected grid cell count after reset: ${after.cellCount}`);
  }

  console.log(
    JSON.stringify(
      {
        ok: true,
        url,
        before,
        after,
      },
      null,
      2,
    ),
  );
}

run().catch((err) => {
  console.error(err.message || err);
  process.exit(1);
});
