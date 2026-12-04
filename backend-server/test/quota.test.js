import test from "node:test";
import assert from "node:assert/strict";
import { computeMembershipQuota, quotaForRenewal } from "../src/lib/quota.js";
import { classQuotaGraceExpired, renewalStartDate } from "../src/lib/membership.js";

test("renewal start date defaults to today even when the old membership ends later", () => {
  assert.equal(
    renewalStartDate(
      new Date("2026-12-04T06:30:00Z"),
      { endDate: "2026-12-31" },
      "UTC",
    ),
    "2026-12-04",
  );
});

test("adds the previous membership's unused classes to a renewed quota", () => {
  const renewed = quotaForRenewal(
    { classQuota: 12 },
    { quota: 12, remaining: 3 },
  );

  assert.deepEqual(renewed, { classQuota: 15, carriedClasses: 3 });
});

test("does not carry classes when the previous quota is exhausted", () => {
  const renewed = quotaForRenewal(
    { classQuota: 12 },
    { quota: 12, remaining: 0 },
  );

  assert.deepEqual(renewed, { classQuota: 12, carriedClasses: 0 });
});

test("does not create a quota or carry classes into a duration-only plan", () => {
  const renewed = quotaForRenewal(
    { classQuota: null },
    { quota: 12, remaining: 3 },
  );

  assert.deepEqual(renewed, { classQuota: null, carriedClasses: 0 });
});

test("class quota remains valid through the 90th day after membership expiry", () => {
  const membership = { endDate: "2026-01-01", classQuota: 12 };
  const quota = computeMembershipQuota(
    membership,
    9,
    new Date("2026-04-01T12:00:00Z"),
    "UTC",
  );

  assert.equal(classQuotaGraceExpired(membership, new Date("2026-04-01T12:00:00Z"), "UTC"), false);
  assert.equal(classQuotaGraceExpired(membership, new Date("2026-04-02T12:00:00Z"), "UTC"), true);
  assert.equal(quota.remaining, 3);
  assert.equal(quota.status, "active");
});

test("duration-only memberships do not apply the class-quota grace expiry", () => {
  assert.equal(
    classQuotaGraceExpired({ endDate: "2026-01-01", classQuota: null }, new Date("2026-06-01T12:00:00Z"), "UTC"),
    false,
  );
});

test("unused classes are reported expired after the grace period", () => {
  const quota = computeMembershipQuota(
    { endDate: "2026-01-01", classQuota: 12 },
    9,
    new Date("2026-04-02T12:00:00Z"),
    "UTC",
  );

  assert.equal(quota.remaining, 0);
  assert.equal(quota.status, "expired");
  assert.equal(quota.label, "Expired");
});

test("renewal does not carry unused classes after the 90-day grace period", () => {
  const expiredQuota = computeMembershipQuota(
    { endDate: "2026-01-01", classQuota: 12 },
    9,
    new Date("2026-04-02T12:00:00Z"),
    "UTC",
  );
  const renewed = quotaForRenewal({ classQuota: 12 }, expiredQuota);

  assert.deepEqual(renewed, { classQuota: 12, carriedClasses: 0 });
});
