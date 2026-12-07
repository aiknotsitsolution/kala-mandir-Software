import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Provider } from "react-redux";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { queryApi } from "@/data/api/queryApi";
import { MembersPage } from "@/pages/members/MembersPage";
import { store } from "@/store";

const { mockData, mockRole } = vi.hoisted(() => ({ mockData: {}, mockRole: { value: "owner" } }));

vi.mock("@/auth/AuthProvider", () => ({
    useAuth: () => ({ session: { profile: { id: "staff", role: mockRole.value } } }),
    useData: () => mockData,
}));

const members = [
    { id: "m1", fullName: "Asha Kapoor", status: "active", effectiveStatus: "active", membershipStatus: "active" },
    { id: "m2", fullName: "Riya Shah", status: "active", effectiveStatus: "expired", membershipStatus: "expired", quota: { quota: 12, attended: 10, remaining: 2, exceeded: 0, status: "warning" } },
    { id: "m3", fullName: "Inactive Student", status: "inactive", effectiveStatus: "inactive", membershipStatus: "active", membership: { status: "active" } },
];
const statusCounts = {
    all: 3,
    active: 1,
    expiring_soon: 0,
    expired: 1,
    suspended: 0,
    inactive: 1,
};

function renderPage() {
    return render(
      <Provider store={store}>
        <MemoryRouter initialEntries={["/members"]}>
          <MembersPage />
        </MemoryRouter>
      </Provider>,
    );
}

describe("MembersPage status cards", () => {
    beforeEach(() => {
        store.dispatch(queryApi.util.resetApiState());
        mockRole.value = "owner";
        Object.assign(mockData, {
            listMembers: vi.fn(async ({ status, page, pageSize }) => {
                const filtered = status === "all" ? members : members.filter((member) => member.effectiveStatus === status);
                return {
                    items: filtered.slice((page - 1) * pageSize, page * pageSize),
                    total: filtered.length,
                    page,
                    pageSize,
                    statusCounts,
                };
            }),
            listPlans: vi.fn(async () => []),
            listStaff: vi.fn(async () => []),
            listClassSlots: vi.fn(async () => []),
            deleteMember: vi.fn(async () => undefined),
        });
    });

    it("allows an admin to delete a student after confirmation", async () => {
        const user = userEvent.setup();
        mockRole.value = "admin";
        renderPage();

        await screen.findByText("Asha Kapoor");
        await user.click(screen.getByRole("button", { name: "Actions for Asha Kapoor" }));
        await user.click(await screen.findByRole("menuitem", { name: "Delete student" }));

        const dialog = screen.getByRole("dialog");
        expect(within(dialog).getByText(/permanently removes the student account/)).toBeInTheDocument();
        await user.click(within(dialog).getByRole("button", { name: "Delete student" }));

        await waitFor(() => expect(mockData.deleteMember).toHaveBeenCalledWith("m1"));
    });

    it("uses the status cards to filter the directory and syncs the selector", async () => {
        const user = userEvent.setup();
        renderPage();

        expect(await screen.findByText("Asha Kapoor")).toBeInTheDocument();
        expect(within(screen.getByRole("button", { name: "Filter students by All students" })).getByText("3")).toBeInTheDocument();
        const expiredCard = screen.getByRole("button", { name: "Filter students by Expired" });
        expect(expiredCard).toHaveAttribute("aria-pressed", "false");

        await user.click(expiredCard);

        expect(await screen.findByText("Riya Shah")).toBeInTheDocument();
        expect(screen.queryByText("Asha Kapoor")).not.toBeInTheDocument();
        expect(expiredCard).toHaveAttribute("aria-pressed", "true");
        await waitFor(() => expect(mockData.listMembers).toHaveBeenLastCalledWith(expect.objectContaining({
            status: "expired",
            page: 1,
        })));
        expect(screen.getByRole("combobox", { name: "Filter by status" })).toHaveTextContent("Expired");
    });

    it("shows account and membership statuses separately", async () => {
        renderPage();

        const student = await screen.findByText("Inactive Student");
        const row = student.closest("tr");

        expect(within(row).getAllByText("Account: Inactive")).toHaveLength(2);
        expect(within(row).getAllByText("Membership: Active")).toHaveLength(2);
    });

    it("shows remaining classes for a member whose membership has ended", async () => {
        renderPage();

        const student = await screen.findByText("Riya Shah");
        const row = student.closest("tr");

        expect(within(row).getAllByText("Membership: Expired")).toHaveLength(2);
        expect(within(row).getByText("2 left")).toBeInTheDocument();
    });

    it("shows expired unused classes as unavailable after the grace period", async () => {
        mockData.listMembers.mockImplementation(async ({ page, pageSize }) => ({
            items: [{ ...members[1], quota: { quota: 12, attended: 10, remaining: 0, exceeded: 0, status: "expired" } }],
            total: 1,
            page,
            pageSize,
            statusCounts,
        }));
        renderPage();

        const student = await screen.findByText("Riya Shah");
        const row = student.closest("tr");

        expect(within(row).getByText("Grace ended")).toBeInTheDocument();
    });

    it("shows class capacity and prevents adding a student to a full slot", async () => {
        const user = userEvent.setup();
        mockData.listClassSlots = vi.fn(async () => [
            {
                id: "full-slot",
                name: "Dance · Advanced",
                classTag: "Dance",
                isActive: true,
                startTime: "09:00",
                endTime: "10:00",
                capacity: 2,
                enrolledCount: 2,
            },
            {
                id: "open-slot",
                name: "Dance · Beginner",
                classTag: "Dance",
                isActive: true,
                startTime: "10:00",
                endTime: "11:00",
                capacity: 4,
                enrolledCount: 3,
            },
        ]);
        renderPage();

        await user.click(screen.getByRole("button", { name: "Add student" }));
        await user.click(screen.getByRole("button", { name: "Dance" }));

        const fullSlot = await screen.findByRole("button", { name: /Advanced/ });
        expect(fullSlot).toBeDisabled();
        expect(fullSlot).toHaveTextContent("2/2 enrolled · Full");

        const openSlot = screen.getByRole("button", { name: /Beginner/ });
        expect(openSlot).toBeEnabled();
        expect(openSlot).toHaveTextContent("3/4 enrolled · 1 left");
        await user.click(openSlot);
        expect(screen.getByLabelText("Selected class capacity")).toHaveTextContent("1 left");
    });
});
