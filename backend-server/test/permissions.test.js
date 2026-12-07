import assert from "node:assert/strict";
import test from "node:test";
import { can } from "../src/lib/permissions.js";

test("admins can delete students, while front desk and trainers cannot", () => {
  assert.equal(can("admin", "members.delete"), true);
  assert.equal(can("front_desk", "members.delete"), false);
  assert.equal(can("trainer", "members.delete"), false);
});
