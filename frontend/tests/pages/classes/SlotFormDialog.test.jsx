import { Provider } from "react-redux";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { queryApi } from "@/data/api/queryApi";
import { ClassSlotsSection, SlotFormDialog } from "@/pages/classes/ClassSlotsSection";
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
            listClassSlots: vi.fn(async () => []),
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

    it("does not show a seat capacity field", async () => {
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

        expect(await screen.findByText("Choose a daily slot")).toBeInTheDocument();
        expect(screen.queryByLabelText(/seat capacity/i)).not.toBeInTheDocument();
    });

    it("shows at most 10 class slots per page", async () => {
        mockData.listClassSlots.mockResolvedValue(Array.from({ length: 11 }, (_, index) => ({
            id: `slot-${index + 1}`,
            name: `Slot ${index + 1}`,
            weekdays: [1],
            startTime: "09:00",
            endTime: "10:00",
            classTag: "Dance",
            enrolledCount: 0,
            isActive: true,
        })));

        render(
          <Provider store={store}>
            <ClassSlotsSection />
          </Provider>,
        );

        expect(await screen.findAllByRole("button", { name: /View roster for/ })).toHaveLength(10);

        await userEvent.setup().click(screen.getByRole("button", { name: "Next page" }));
        expect(await screen.findByRole("button", { name: "View roster for Slot 11" })).toBeInTheDocument();
        expect(screen.getAllByRole("button", { name: /View roster for/ })).toHaveLength(1);
    });
});
