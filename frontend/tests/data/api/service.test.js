import { beforeEach, describe, expect, it, vi } from "vitest";

const { apiGetMock } = vi.hoisted(() => ({ apiGetMock: vi.fn() }));

vi.mock("@/data/api/client", () => ({
    apiDelete: vi.fn(),
    apiGet: apiGetMock,
    apiPatch: vi.fn(),
    apiPost: vi.fn(),
    ApiError: class ApiError extends Error {},
}));

import { ApiDataService } from "@/data/api/service";

describe("ApiDataService.getMyMemberProfile", () => {
    beforeEach(() => {
        apiGetMock.mockReset();
        apiGetMock.mockResolvedValue({
            gym: { timezone: "Asia/Kolkata" },
            member: {
                id: "member-1",
                fullName: "Asha Student",
                status: "active",
                effectiveStatus: "expired",
                membershipStatus: "expired",
                membership: {
                    id: "membership-1",
                    planId: "plan-1",
                    planName: "Monthly plan",
                    planDurationValue: 1,
                    planDurationUnit: "month",
                    startDate: "2026-01-01",
                    endDate: "2026-01-31",
                    status: "active",
                },
            },
        });
    });

    it("preserves account and date-based membership statuses separately", async () => {
        const profile = await new ApiDataService("gym-1").getMyMemberProfile();

        expect(profile.status).toBe("active");
        expect(profile.effectiveStatus).toBe("expired");
        expect(profile.membershipStatus).toBe("expired");
    });
});
