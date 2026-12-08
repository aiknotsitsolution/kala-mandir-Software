import { Provider } from "react-redux";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { queryApi } from "@/data/api/queryApi";
import { DashboardPage } from "@/pages/DashboardPage";
import { store } from "@/store";

const { mockData, mockRole } = vi.hoisted(() => ({
    mockData: {},
    mockRole: { current: "owner" },
}));

vi.mock("@/auth/hooks", () => ({
    useAuth: () => ({ session: { profile: { id: "staff", role: mockRole.current } } }),
    useData: () => mockData,
}));

vi.mock("recharts", () => {
    const Plot = ({ children }) => <div>{children}</div>;
    return {
        Area: Plot,
        AreaChart: Plot,
        Bar: Plot,
        BarChart: Plot,
        CartesianGrid: Plot,
        Cell: Plot,
        Pie: Plot,
        PieChart: Plot,
        ResponsiveContainer: Plot,
        Tooltip: Plot,
        XAxis: Plot,
        YAxis: Plot,
    };
});

function renderDashboard() {
    return render(
      <Provider store={store}>
        <MemoryRouter>
          <DashboardPage/>
        </MemoryRouter>
      </Provider>,
    );
}

describe("DashboardPage", () => {
    beforeEach(() => {
        store.dispatch(queryApi.util.resetApiState());
        mockRole.current = "owner";
        Object.assign(mockData, {
            getDashboardStats: vi.fn(async () => ({
                activeMembers: 18,
                totalMembers: 22,
                newThisMonth: 3,
                expiringSoon: 2,
                expiredMembers: 1,
                todayAttendance: 7,
                currentCheckIns: 4,
                monthlyRevenue: 12000,
                previousMonthRevenue: 10000,
                pendingPayments: 2,
                pendingAmount: 4500,
                totalPayments: 87000,
            })),
            getAttendanceTrend: vi.fn(async () => [{ date: "2026-12-04", count: 7 }]),
            getRevenueTrend: vi.fn(async () => [
                { month: "2026-11", label: "Nov", revenue: 10000 },
                { month: "2026-12", label: "Dec", revenue: 12000 },
            ]),
            getPlanDistribution: vi.fn(async () => [{ planId: "plan1", planName: "Dance 5", count: 8 }]),
            getRecentCheckIns: vi.fn(async () => [{
                id: "visit1",
                memberId: "member1",
                memberName: "Asha Kapoor",
                memberPhoto: null,
                checkIn: "2026-12-04T08:30:00.000Z",
                status: "checked_in",
            }]),
            getRecentMembers: vi.fn(async () => [{
                id: "member2",
                fullName: "Nisha Rao",
                photoUrl: null,
                joinDate: "2026-12-03",
                createdAt: "2026-12-03T08:30:00.000Z",
                effectiveStatus: "active",
            }]),
            getUpcomingExpiries: vi.fn(async () => [{
                id: "member3",
                fullName: "Riya Shah",
                photoUrl: null,
                planName: "Dance 5",
                membership: { endDate: "2026-12-10" },
                effectiveStatus: "expiring_soon",
            }]),
            getLastDeactivatedMember: vi.fn(async () => null),
            listClasses: vi.fn(async () => []),
        });
    });

    it("renders the dashboard panels and updates the attendance range", async () => {
        const user = userEvent.setup();
        renderDashboard();

        expect(await screen.findByText("Attendance trend")).toBeInTheDocument();
        expect(screen.getByText("Revenue trend")).toBeInTheDocument();
        expect(screen.getByText("Recent check-ins")).toBeInTheDocument();
        expect(screen.getByText("Asha Kapoor")).toBeInTheDocument();
        expect(screen.getByText("New students")).toBeInTheDocument();
        expect(screen.getByText("Nisha Rao")).toBeInTheDocument();
        expect(screen.getByText("Upcoming expiries")).toBeInTheDocument();
        expect(screen.getByText("Riya Shah")).toBeInTheDocument();
        expect(screen.getByText("Collected this month")).toBeInTheDocument();
        expect(screen.getByText("Pending dues")).toBeInTheDocument();
        expect(screen.getByText("Collected all time")).toBeInTheDocument();
        const collectedAllTimeCard = screen.getByText("Collected all time").closest("a");
        expect(collectedAllTimeCard.querySelector("p[style]").style.color).toBe("var(--primary)");

        await user.click(screen.getByRole("button", { name: "7d" }));
        await waitFor(() => expect(mockData.getAttendanceTrend).toHaveBeenLastCalledWith(7));
    });

    it("does not fetch or display financial information for trainers", async () => {
        mockRole.current = "trainer";
        renderDashboard();

        expect(await screen.findByText("Attendance trend")).toBeInTheDocument();
        expect(screen.queryByText("Revenue trend")).not.toBeInTheDocument();
        expect(screen.queryByText("Pending dues")).not.toBeInTheDocument();
        expect(mockData.getRevenueTrend).not.toHaveBeenCalled();
    });
});
