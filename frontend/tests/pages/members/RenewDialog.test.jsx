import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { RenewDialog } from "@/pages/members/RenewDialog";

const member = {
    id: "m1",
    fullName: "Asha Kapoor",
    planName: "Monthly plan",
    endDate: "2026-01-31",
    membership: { planId: "p1", classQuota: 12 },
    quota: { quota: 12, remaining: 3 },
};

const plans = [{
    id: "p1",
    name: "Monthly plan",
    isActive: true,
    price: 1000,
    durationValue: 1,
    durationUnit: "month",
    classQuota: 12,
}];

function renderDialog(onSave = vi.fn(async () => true)) {
    render(
      <RenewDialog
        open
        onOpenChange={vi.fn()}
        member={member}
        plans={plans}
        onSave={onSave}
      />,
    );
    return onSave;
}

describe("RenewDialog class carry-forward choice", () => {
    it("does not carry remaining classes unless explicitly selected", async () => {
        const user = userEvent.setup();
        const onSave = renderDialog();

        const checkbox = screen.getByRole("checkbox", { name: /Add 3 remaining classes/ });
        expect(checkbox).not.toBeChecked();
        await user.click(screen.getByRole("button", { name: "Confirm renewal" }));

        await waitFor(() => {
            expect(onSave).toHaveBeenCalledWith(expect.objectContaining({
                carryForwardClasses: false,
            }));
        });
    });

    it("sends the carry-forward choice when selected", async () => {
        const user = userEvent.setup();
        const onSave = renderDialog();

        await user.click(screen.getByRole("checkbox", { name: /Add 3 remaining classes/ }));
        await user.click(screen.getByRole("button", { name: "Confirm renewal" }));

        await waitFor(() => {
            expect(onSave).toHaveBeenCalledWith(expect.objectContaining({
                carryForwardClasses: true,
            }));
        });
    });
});
