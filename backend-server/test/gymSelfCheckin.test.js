import test from "node:test";
import assert from "node:assert/strict";
import { selectOutOfWindowSlot } from "../src/services/gymSelfCheckin.js";

const slots = [
  { name: "Morning", startTime: "08:00", endTime: "09:00" },
  { name: "Evening", startTime: "17:00", endTime: "18:00" },
];

test("out-of-window check-in prefers the member's assigned preferred slot", () => {
  const selected = selectOutOfWindowSlot({ preferredSlot: "08:00-09:00" }, slots, 12 * 60);
  assert.equal(selected.name, "Morning");
});

test("out-of-window check-in uses the next scheduled slot when no preference matches", () => {
  const selected = selectOutOfWindowSlot({ preferredSlot: null }, slots, 12 * 60);
  assert.equal(selected.name, "Evening");
});

test("out-of-window check-in falls back to the last scheduled slot after class hours", () => {
  const selected = selectOutOfWindowSlot({ preferredSlot: null }, slots, 20 * 60);
  assert.equal(selected.name, "Evening");
});

test("out-of-window check-in has no fallback when no class is scheduled today", () => {
  assert.equal(selectOutOfWindowSlot({ preferredSlot: null }, [], 12 * 60), null);
});
