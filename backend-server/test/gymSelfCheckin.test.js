import test from "node:test";
import assert from "node:assert/strict";
import { assertSelfCheckinAllowed, slotsForSelfCheckIn } from "../src/services/gymSelfCheckin.js";

const slots = [
  { name: "Morning", startTime: "08:00", endTime: "09:00" },
  { name: "Evening", startTime: "17:00", endTime: "18:00" },
];

test("studio QR selects every enrolled class regardless of scheduled time", () => {
  const enrolledSlots = { dayKey: "2026-12-03", scheduledSlots: slots, slots: [] };
  assert.deepEqual(slotsForSelfCheckIn(enrolledSlots).slots, slots);
});

test("studio QR uses only the class selected by a student with multiple enrollments", () => {
  const enrolledSlots = {
    dayKey: "2026-12-03",
    scheduledSlots: [
      { _id: "slot-kathak", ...slots[0] },
      { _id: "slot-bharatanatyam", ...slots[1] },
    ],
    slots: [],
  };
  assert.deepEqual(
    slotsForSelfCheckIn(enrolledSlots, "slot-bharatanatyam").slots,
    [enrolledSlots.scheduledSlots[1]],
  );
});

test("self check-in remains valid when no enrolled class slot is scheduled", () => {
  const enrolledSlots = { dayKey: "2026-12-03", scheduledSlots: [], slots: [] };
  assert.deepEqual(slotsForSelfCheckIn(enrolledSlots), enrolledSlots);
});

test("studio QR check-in is not blocked by configured opening hours", () => {
  assert.doesNotThrow(() => assertSelfCheckinAllowed({
    gym: {
      enforceSlotHours: true,
      timeSlots: [{ start: "08:00", end: "09:00" }],
      enforceLocation: false,
    },
    tz: "Asia/Kolkata",
    now: new Date("2026-12-03T14:00:00.000Z"),
  }));
});
