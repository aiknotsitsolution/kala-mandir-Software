import test from "node:test";
import assert from "node:assert/strict";
import { rosterStatusCountsQuota } from "../src/services/classAttendance.js";

test("absent and other attended roster statuses consume one paid class", () => {
  assert.equal(rosterStatusCountsQuota("present"), true);
  assert.equal(rosterStatusCountsQuota("late"), true);
  assert.equal(rosterStatusCountsQuota("absent"), true);
  assert.equal(rosterStatusCountsQuota("leave"), true);
});

test("holiday roster status does not consume a paid class", () => {
  assert.equal(rosterStatusCountsQuota("holiday"), false);
  assert.equal(rosterStatusCountsQuota(null), false);
});
