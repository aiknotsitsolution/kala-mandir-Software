import test from "node:test";
import assert from "node:assert/strict";
import { toMemberWithMembership } from "../src/lib/serialize.js";

test("keeps account status separate from expired membership status", () => {
  const member = toMemberWithMembership(
    {
      _id: "member-1",
      gymId: "gym-1",
      fullName: "Asha Kapoor",
      status: "inactive",
    },
    {
      _id: "membership-1",
      gymId: "gym-1",
      memberId: "member-1",
      planId: "plan-1",
      startDate: new Date("2025-12-01T00:00:00.000Z"),
      endDate: new Date("2026-01-01T00:00:00.000Z"),
      status: "active",
      classQuota: 12,
    },
    null,
    {
      now: new Date("2026-04-01T12:00:00.000Z"),
      tz: "UTC",
    },
  );

  assert.equal(member.status, "inactive");
  assert.equal(member.membershipStatus, "expired");
  assert.equal(member.effectiveStatus, "inactive");
});
