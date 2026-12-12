import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const navigation = await readFile(new URL("../components/home-visual-navigation.tsx", import.meta.url), "utf8");
const home = await readFile(new URL("../routes/home.tsx", import.meta.url), "utf8");
const styles = await readFile(new URL("../app.css", import.meta.url), "utf8");

test("home photography uses lazy local WebPs with responsive CAD counterpart and real alt text", async () => {
  const photos = navigation.match(/<img\b[^>]+>/g);
  assert.equal(photos.length, 6);
  for (const photo of photos) {
    assert.match(photo, /loading="lazy"/);
    assert.match(photo, /decoding="async"/);
    assert.match(photo, /alt="[^"]+"/);
  }
  for (const width of [720, 1440, 2400]) assert.ok(navigation.includes(`infantry-04-${width}.webp ${width}w`));
  for (const [path] of navigation.matchAll(/\/assets\/images\/[^" ]+\.webp/g)) {
    const image = await readFile(new URL(`../../../../public${path}`, import.meta.url));
    assert.equal(image.toString("ascii", 8, 12), "WEBP", path);
    assert.ok(image.length < 300_000, path);
  }
});

test("sponsors show a readable brand fallback while an image loads or fails", () => {
  assert.match(home, /function HomeSponsorImage\(/);
  assert.match(home, /className="home-sponsor-fallback"/);
  assert.match(home, /onLoad=\{\(\) => setLoaded\(true\)\}/);
  assert.match(home, /onError=\{\(\) => setLoaded\(false\)\}/);
  assert.match(home, /<HomeSponsorImage src="\/assets\/images\/Sponsors\/dji\.svg"/);
  assert.match(home, /<HomeSponsorImage src=\{sponsor\.image\} alt=\{sponsor\.name\}/);
  assert.match(styles, /\.home-sponsor-image > img\[data-loaded="true"\] \{ opacity: 1; \}/);
});
