import test from "node:test";
import assert from "node:assert/strict";
import { computeMembershipQuota, quotaForRenewal } from "../src/lib/quota.js";
import {
  classQuotaGraceExpired,
  renewalStartDate,
  activePeriodEndDate,
  activePeriodDaysRemaining,
  effectiveStatus,
  checkEligibility,
} from "../src/lib/membership.js";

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
    true,
  );

  assert.deepEqual(renewed, { classQuota: 15, carriedClasses: 3 });
});

test("does not automatically carry unused classes into a renewal", () => {
  const renewed = quotaForRenewal(
    { classQuota: 12 },
    { quota: 12, remaining: 3 },
  );

  assert.deepEqual(renewed, { classQuota: 12, carriedClasses: 0 });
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

test("90-day active period uses join date for its end date and countdown", () => {
  const joinDate = "2026-01-01";
  assert.equal(activePeriodEndDate(joinDate), "2026-04-01");
  assert.equal(
    activePeriodDaysRemaining(joinDate, new Date("2026-01-01T12:00:00Z"), "UTC"),
    90,
  );
  assert.equal(
    activePeriodDaysRemaining(joinDate, new Date("2026-04-02T12:00:00Z"), "UTC"),
    0,
  );
});

test("membership remains active and check-in eligible through day 90 from joining", () => {
  const membership = { startDate: "2026-01-01", endDate: "2026-01-31", status: "active" };
  const params = {
    memberStatus: "active",
    membership,
    joinDate: "2026-01-01",
    settings: { allowExpiredCheckin: false },
    timeZone: "UTC",
  };
  assert.equal(effectiveStatus(membership, "active", new Date("2026-03-31T12:00:00Z"), 7, "UTC", "2026-01-01"), "active");
  assert.equal(checkEligibility({ ...params, now: new Date("2026-03-31T12:00:00Z") }).eligible, true);
  assert.equal(effectiveStatus(membership, "active", new Date("2026-04-01T12:00:00Z"), 7, "UTC", "2026-01-01"), "active");
  assert.equal(checkEligibility({ ...params, now: new Date("2026-04-01T12:00:00Z") }).eligible, true);
  assert.equal(effectiveStatus(membership, "active", new Date("2026-04-02T12:00:00Z"), 7, "UTC", "2026-01-01"), "expired");
  assert.equal(checkEligibility({ ...params, now: new Date("2026-04-02T12:00:00Z") }).eligible, false);
});

test("the 90-day join window does not override inactive or suspended statuses", () => {
  const membership = { startDate: "2026-01-01", endDate: "2026-01-31", status: "suspended" };
  assert.equal(effectiveStatus(membership, "inactive", new Date("2026-02-01T12:00:00Z"), 7, "UTC", "2026-01-01"), "inactive");
  assert.equal(effectiveStatus(membership, "active", new Date("2026-02-01T12:00:00Z"), 7, "UTC", "2026-01-01"), "suspended");
});
