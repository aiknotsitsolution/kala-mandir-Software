import test from "node:test";
import assert from "node:assert/strict";
import { isCheckinCooldownActive } from "../src/services/checkin.js";

const now = new Date("2026-12-04T10:00:00.000Z");
const lastCheckIn = new Date("2026-12-04T09:30:00.000Z");

test("member studio QR check-in can skip the configured cooldown", () => {
  assert.equal(isCheckinCooldownActive({ lastCheckIn, now, cooldownMinutes: 60, skipCooldown: true }), false);
});

test("regular check-ins still respect the configured cooldown", () => {
  assert.equal(isCheckinCooldownActive({ lastCheckIn, now, cooldownMinutes: 60 }), true);
});
