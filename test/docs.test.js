import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

test("npm and the README use the same package description", () => {
  const readme = readFileSync(new URL("../README.md", import.meta.url), "utf8");
  const pkg = JSON.parse(
    readFileSync(new URL("../package.json", import.meta.url), "utf8"),
  );
  const [, introduction] = readme.trim().split(/\r?\n\r?\n/);
  assert.equal(introduction, pkg.description);
});
