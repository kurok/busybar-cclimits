import assert from "node:assert/strict";
import test from "node:test";
import { configFromSettings, decodeUsage, demoUsage, rowValues } from "../src/usage.ts";

const token = "a".repeat(43);
const now = 1_800_000_000;

const settings = (endpoint, companion_token = token) => ({ endpoint, companion_token });

test("only unconfigured settings start in demo mode", () => {
  assert.equal(configFromSettings({}).mode, "demo");
  assert.equal(configFromSettings(settings("", token)).mode, "setup");
  assert.equal(configFromSettings(settings("http://192.168.1.2:8766/v1/limits", "")).mode, "setup");
});

test("the companion token can only be sent to a local IPv4 HTTP endpoint", () => {
  const endpoint = "http://192.168.1.2:8766/v1/limits";
  assert.deepEqual(configFromSettings(settings(endpoint)), { mode: "live", endpoint, token });
  assert.equal(configFromSettings(settings("http://127.0.0.1:8766/v1/limits")).mode, "live");
  for (const bad of ["http://8.8.8.8/v1/limits", "http://192.168.1.2@host/v1/limits", "http://192.168.1.2:8766/v1/limits?token=hi", "http://192.168.1.300/v1/limits"]) {
    assert.equal(configFromSettings(settings(bad)).mode, "setup");
  }
});

test("usage payload uses only supported windows and rejects invalid values", () => {
  assert.equal(decodeUsage({ version: 2 }), null);
  assert.equal(decodeUsage({ version: 1, five_hour: { used_percentage: -10 } }), null);
  assert.deepEqual(decodeUsage({
    version: 1,
    five_hour: null,
    seven_day: { used_percentage: 31, resets_at: now + 100, other: "ignored" },
  }), { fiveHour: null, sevenDay: { used: 31, resetsAt: now + 100 } });
});

test("display counts down and shows zero when the window resets", () => {
  const window = { used: 82, resetsAt: now + 4620 };
  assert.deepEqual(rowValues(window, now), { used: 82, percent: "82%", reset: "1H17" });
  assert.deepEqual(rowValues(window, now + 4600), { used: 82, percent: "82%", reset: "1M" });
  assert.deepEqual(rowValues(window, now + 4620), { used: 0, percent: "0%", reset: "--" });
  assert.deepEqual(rowValues(null, now), { used: 0, percent: "--", reset: "--" });
});

test("bundled demo starts with synthetic usage and a running reset countdown", () => {
  const demo = demoUsage(now);
  assert.deepEqual(rowValues(demo.fiveHour, now), { used: 82, percent: "82%", reset: "1H17" });
  assert.equal(rowValues(demo.sevenDay, now).percent, "34%");
});
