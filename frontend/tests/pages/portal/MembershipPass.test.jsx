import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { MembershipPass } from "@/pages/portal/MembershipPass";

describe("MembershipPass", () => {
    it("shows account status separately from expired membership status", () => {
        render(
          <MembershipPass
            profile={{
                fullName: "Asha Student",
                status: "active",
                effectiveStatus: "expired",
                membershipStatus: "expired",
                membership: {
                    planName: "Monthly plan",
                    startDate: "2026-01-01",
                    endDate: "2026-01-31",
                },
            }}
          />,
        );

        expect(screen.getByText("Active")).toBeInTheDocument();
        expect(screen.getByText("Membership: Expired")).toBeInTheDocument();
    });
});
