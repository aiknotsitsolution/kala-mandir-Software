import { Provider } from "react-redux";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { queryApi } from "@/data/api/queryApi";
import { SlotFormDialog } from "@/pages/classes/ClassSlotsSection";
import { store } from "@/store";

const { mockData } = vi.hoisted(() => ({ mockData: {} }));

vi.mock("@/auth/AuthProvider", () => ({
    useAuth: () => ({ session: { profile: { id: "owner", role: "owner" } } }),
    useData: () => mockData,
}));

describe("SlotFormDialog daily slot picker", () => {
    beforeEach(() => {
        store.dispatch(queryApi.util.resetApiState());
        let dailySlots = [{ start: "09:00", end: "10:00" }];
        Object.assign(mockData, {
            listStaff: vi.fn(async () => []),
            getGymFresh: vi.fn(async () => ({ timeSlots: dailySlots })),
            updateTimeSlots: vi.fn(async (nextSlots) => {
                dailySlots = nextSlots;
                return { timeSlots: dailySlots };
            }),
        });
    });

    it("adds a daily slot from the class slot dropdown and selects it", async () => {
        const user = userEvent.setup();
        render(
          <Provider store={store}>
            <SlotFormDialog
              open
              onOpenChange={vi.fn()}
              slot={null}
              onSave={vi.fn()}
              canAddDailySlot
            />
          </Provider>,
        );

        await user.click(await screen.findByText("Choose a daily slot"));
        await user.click(await screen.findByRole("option", { name: "Add slot" }));
        await user.click(screen.getByRole("button", { name: "Save slot" }));

        await waitFor(() => {
            expect(mockData.updateTimeSlots).toHaveBeenCalledWith([
                { start: "08:00", end: "09:00" },
                { start: "09:00", end: "10:00" },
            ]);
        });
        expect(await screen.findByText("8:00 AM – 9:00 AM")).toBeInTheDocument();
    });
});
