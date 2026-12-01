import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";

const { satisfies } = createRequire(import.meta.url)("semver") as {
  satisfies(version: string, range: string): boolean;
};
const manifest = JSON.parse(readFileSync(new URL("../paseo-plugin.json", import.meta.url), "utf8"));

test("callback plugin admits the verified Paseo 0.18.2 host", () => {
  assert.ok(satisfies("0.18.2", manifest.requirements.paseo),
    `Paseo 0.18.2 is excluded by ${manifest.requirements.paseo}`);
});

test("callback compatibility remains bounded before the next unverified minor", () => {
  assert.equal(satisfies("0.19.0", manifest.requirements.paseo), false);
});
