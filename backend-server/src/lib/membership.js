/**
 * Membership business rules — server port of src/lib/membership.ts.
 * Single source of truth for eligibility, expiry math and renewal windows.
 */

import {
  addDays,
  addMonthsClamped,
  parseDateOnly,
  ymdInTz,
  DEFAULT_GYM_TIMEZONE,
} from "./dates.js";

/** End date for a plan starting on `start` (UTC date-only semantics). */
export function computeEndDate(start, durationValue, durationUnit) {
  const value = Math.max(1, Math.trunc(Number(durationValue) || 1));
  switch (durationUnit) {
    case "day":
      return addDays(start, value);
    case "week":
      return addDays(start, value * 7);
    case "month":
      return addMonthsClamped(start, value);
    case "year":
      return addMonthsClamped(start, value * 12);
    default:
      return addDays(start, value);
  }
}

/** `YYYY-MM-DD` end date for a plan starting on `startDate` (string or Date). */
export function planEndDate(startDate, plan) {
  const start = typeof startDate === "string" ? parseDateOnly(startDate) : startDate;
  return computeEndDate(start, plan.durationValue, plan.durationUnit).toISOString().slice(0, 10);
}

/**
 * Effective status combining stored status with calendar dates in the gym tz.
 * `membership` needs {startDate, endDate, status} with date-only strings.
 * When supplied, `joinDate` provides a minimum 90-day active window.
 */
export function effectiveStatus(membership, memberStatus, now = new Date(), expiringSoonDays = 7, timeZone = DEFAULT_GYM_TIMEZONE, joinDate = null) {
  if (memberStatus === "inactive") return "inactive";
  if (!membership) return "none";

  const today = parseDateOnly(ymdInTz(now, timeZone));
  const start = parseDateOnly(membership.startDate);
  const end = parseDateOnly(membership.endDate);
  const activePeriodEnd = joinDate
    ? addDays(parseDateOnly(joinDate), 90)
    : end;

  if (membership.status === "suspended") return "suspended";
  if (membership.status === "cancelled") return "cancelled";
  if (membership.status === "inactive") return "inactive";
  if (today < start) return "none";
  if (today > end && today > activePeriodEnd) return "expired";
  if (today > end) return "active";

  const daysLeft = Math.round((end.getTime() - today.getTime()) / 86_400_000);
  if (daysLeft <= expiringSoonDays) return "expiring_soon";
  return "active";
}

export function daysRemaining(membership, now = new Date(), timeZone = DEFAULT_GYM_TIMEZONE) {
  if (!membership?.endDate) return null;
  const today = parseDateOnly(ymdInTz(now, timeZone));
  const end = parseDateOnly(membership.endDate);
  return Math.round((end.getTime() - today.getTime()) / 86_400_000);
}

/** End date of the student's 90-day active period from their join date. */
export function activePeriodEndDate(joinDate) {
  if (!joinDate) return null;
  return ymdInTz(addDays(parseDateOnly(joinDate), 90), DEFAULT_GYM_TIMEZONE);
}

/** Calendar days remaining in the student's 90-day active period. */
export function activePeriodDaysRemaining(joinDate, now = new Date(), timeZone = DEFAULT_GYM_TIMEZONE) {
  const endDate = activePeriodEndDate(joinDate);
  if (!endDate) return null;
  const today = parseDateOnly(ymdInTz(now, timeZone));
  const end = parseDateOnly(endDate);
  return Math.max(0, Math.round((end.getTime() - today.getTime()) / 86_400_000));
}

/** Unused class quota expires 90 calendar days after the membership end date. */
export function classQuotaGraceExpired(membership, now = new Date(), timeZone = DEFAULT_GYM_TIMEZONE) {
  if (!membership?.endDate || membership.classQuota == null) return false;
  const today = parseDateOnly(ymdInTz(now, timeZone));
  const lastGraceDay = addDays(parseDateOnly(membership.endDate), 90);
  return today > lastGraceDay;
}

/** Whether an attendance scan should be accepted for this membership. */
export function checkEligibility({ memberStatus, membership, joinDate = null, settings, now = new Date(), timeZone = DEFAULT_GYM_TIMEZONE, expiringSoonDays = 7 }) {
  const status = effectiveStatus(membership, memberStatus, now, expiringSoonDays, timeZone, joinDate);

  if (status === "inactive") return { eligible: false, status, reason: "member_inactive" };
  if (status === "none") return { eligible: false, status, reason: "no_membership" };
  if (status === "expired") {
    if (settings.allowExpiredCheckin) return { eligible: true, status };
    return { eligible: false, status, reason: "expired" };
  }
  if (status === "suspended" || status === "cancelled") {
    return { eligible: false, status, reason: "suspended" };
  }
  return { eligible: true, status };
}

/** Latest membership (by end date) among a member's memberships. */
export function currentMembership(memberships) {
  if (!memberships || memberships.length === 0) return null;
  return [...memberships].sort((a, b) => (a.endDate < b.endDate ? 1 : -1))[0] ?? null;
}

/**
 * Start date for a renewal or assignment. Renewals begin on today regardless
 * of the previous membership's end date; staff can still override it manually.
 */
export function renewalStartDate(now, _current, timeZone = DEFAULT_GYM_TIMEZONE) {
  return ymdInTz(now, timeZone);
}

/** Balance still owed for a membership given its payments. */
export function membershipBalance(price, discount, payments) {
  const due = Math.max(0, price - Math.max(0, discount));
  const paid = payments
    .filter((p) => p.status === "paid" || p.status === "partial")
    .reduce((sum, p) => sum + (Number.isFinite(p.amount) ? p.amount : 0), 0);
  return Math.max(0, Math.round((due - paid) * 100) / 100);
}

export function membershipSummary(membership) {
  if (!membership) return "No membership";
  return `${membership.planName ?? "Plan"} · until ${membership.endDate}`;
}
