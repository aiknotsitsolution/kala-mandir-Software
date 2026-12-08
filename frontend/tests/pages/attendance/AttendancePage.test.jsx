import { Provider } from "react-redux";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { queryApi } from "@/data/api/queryApi";
import { AttendancePage } from "@/pages/attendance/AttendancePage";
import { store } from "@/store";

const { mockData, mockDownloadCsv, mockToCsv } = vi.hoisted(() => ({
    mockData: {},
    mockDownloadCsv: vi.fn(),
    mockToCsv: vi.fn((rows) => rows.map((row) => row.memberName).join(",")),
}));

vi.mock("@/lib/csv", () => ({
    downloadCsv: mockDownloadCsv,
    toCsv: mockToCsv,
}));

vi.mock("@/pages/attendance/CameraScanner", () => ({
    CameraScanner: ({ active, onDecoded }) => active
        ? <button type="button" onClick={() => onDecoded("PGS1:0123456789abcdef0123456789abcdef")}>Simulate student QR</button>
        : null,
}));

vi.mock("@/auth/hooks", () => ({
    useAuth: () => ({ session: { profile: { id: "owner", role: "owner" } } }),
    useData: () => mockData,
}));

function renderPage(initialEntry = "/attendance") {
    return render(
      <Provider store={store}>
        <MemoryRouter initialEntries={[initialEntry]}>
          <AttendancePage/>
        </MemoryRouter>
      </Provider>,
    );
}

describe("AttendancePage tabs and data loading", () => {
    beforeEach(() => {
        store.dispatch(queryApi.util.resetApiState());
        mockDownloadCsv.mockReset();
        mockToCsv.mockClear();
        Object.assign(mockData, {
            getClassDaySummary: vi.fn(async () => ({})),
            listClassSlots: vi.fn(async () => [{
                id: "slot1",
                name: "Ballet",
                isActive: true,
                startTime: "09:00",
                endTime: "10:00",
                weekdays: [new Date().getDay()],
            }, {
                id: "slot2",
                name: "Jazz",
                isActive: true,
                startTime: "18:00",
                endTime: "19:00",
                weekdays: [new Date().getDay()],
            }]),
            listAllMembers: vi.fn(async () => [
                { id: "m1", fullName: "Asha Kapoor", status: "active" },
                { id: "m2", fullName: "Riya Shah", status: "active" },
                { id: "m3", fullName: "Inactive Student", status: "inactive" },
            ]),
            listMembers: vi.fn(async () => ({ items: [] })),
            listAttendance: vi.fn(async () => ({
                items: [{ id: "a1", memberId: "m1", attendanceStatus: "present" }],
                total: 1,
                page: 1,
                pageSize: 100,
            })),
            markRosterAttendance: vi.fn(async ({ marks }) => ({
                status: "ok",
                results: marks.map((mark) => ({
                    memberId: mark.memberId,
                    status: "ok",
                    attendanceStatus: mark.status,
                })),
            })),
            getClassRoster: vi.fn(async () => ({
                students: [
                    { memberId: "m1", fullName: "Asha Kapoor", enrolled: true, trainerName: "Maya Joshi", attendanceStatus: "present" },
                    { memberId: "m2", fullName: "Riya Shah", enrolled: false, trainerName: "Neha Shah", attendanceStatus: "absent" },
                ],
            })),
        });
    });

    it("opens on the first View All tab and loads only its attendance list", async () => {
        renderPage();

        const viewAllTab = screen.getByRole("tab", { name: "View All" });
        expect(screen.getAllByRole("tab")[0]).toBe(viewAllTab);
        expect(viewAllTab).toHaveAttribute("aria-selected", "true");
        expect(await screen.findByText("Asha Kapoor")).toBeInTheDocument();
        expect(screen.getByText("Riya Shah")).toBeInTheDocument();
        expect(screen.getAllByText("Not marked")).toHaveLength(2);
        expect(screen.getByText("Active Students")).toBeInTheDocument();
        expect(screen.queryByText("Total Students")).not.toBeInTheDocument();
        expect(screen.queryByText("Inactive Student")).not.toBeInTheDocument();
        expect(mockData.listAttendance).toHaveBeenCalledTimes(1);
        expect(mockData.listAttendance).toHaveBeenCalledWith(expect.objectContaining({
            from: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/),
            to: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/),
        }));
        expect(mockData.listAllMembers).toHaveBeenCalledTimes(1);
        expect(mockData.getClassRoster).not.toHaveBeenCalled();
    });

    it("keeps the selected non-default tab and fetches its data only when opened", async () => {
        const user = userEvent.setup();
        renderPage();

        await screen.findByText("Asha Kapoor");
        await user.click(screen.getByRole("tab", { name: /Mark/ }));
        expect(screen.getByRole("tab", { name: /Mark/ })).toHaveAttribute("aria-selected", "true");
        expect(mockData.listAttendance).toHaveBeenCalledTimes(1);

        await user.click(screen.getByRole("tab", { name: /Slot Attendance/ }));
        expect(screen.getByRole("tab", { name: /Slot Attendance/ })).toHaveAttribute("aria-selected", "true");
        await waitFor(() => expect(mockData.listAttendance).toHaveBeenCalledTimes(2));
    });

    it("shows attendance for students outside the selected slot roster", async () => {
        renderPage("/attendance?tab=mark");

        expect(await screen.findByText("Asha Kapoor")).toBeInTheDocument();
        expect(screen.getByText("Riya Shah")).toBeInTheDocument();
        await waitFor(() => {
            expect(screen.getByRole("button", { name: "Remove attendance for Riya Shah" })).toBeInTheDocument();
        });
        expect(screen.getAllByRole("button", { name: "Edit attendance for Riya Shah" })).toHaveLength(1);
    });

    it("saves an absent status for a walk-in student in the selected class", async () => {
        const user = userEvent.setup();
        mockData.getClassRoster = vi.fn(async () => ({
            students: [{
                memberId: "m1",
                fullName: "Asha Kapoor",
                enrolled: true,
                enrolledSlotIds: ["slot1"],
                attendanceStatus: null,
            }],
        }));
        mockData.listMembers = vi.fn(async () => ({
            items: [{ id: "walkin-1", fullName: "Walk-in Student", status: "active" }],
        }));
        renderPage("/attendance?tab=mark");

        expect(await screen.findByText("Asha Kapoor")).toBeInTheDocument();
        await user.type(screen.getAllByRole("textbox", { name: "Search student" })[0], "Walk-in");
        await user.click(await screen.findByRole("button", { name: "Mark Walk-in Student absent" }));

        await waitFor(() => {
            expect(mockData.markRosterAttendance).toHaveBeenCalledWith(expect.objectContaining({
                slotId: expect.stringMatching(/^slot[12]$/),
                marks: [{ memberId: "walkin-1", status: "absent" }],
            }));
        });
    });

    it("marks the selected class slot for a student enrolled in two classes", async () => {
        const user = userEvent.setup();
        mockData.getClassRoster = vi.fn(async (slotId) => ({
            students: [{
                memberId: "m1",
                fullName: "Asha Kapoor",
                enrolled: true,
                enrolledSlotIds: ["slot1", "slot2"],
                attendanceStatus: null,
            }],
            slot: { id: slotId },
        }));
        renderPage("/attendance?tab=mark");

        expect(await screen.findByText("Asha Kapoor")).toBeInTheDocument();
        await user.selectOptions(screen.getByRole("combobox", { name: "Class for Asha Kapoor" }), "slot1");
        await user.click(screen.getByRole("button", { name: "Present" }));
        await user.click(screen.getByRole("button", { name: "Save (1)" }));

        await waitFor(() => {
            expect(mockData.markRosterAttendance).toHaveBeenCalledWith(expect.objectContaining({
                slotId: "slot1",
                marks: [expect.objectContaining({ memberId: "m1", status: "present" })],
            }));
        });
    });

    it("scans a student QR, lets staff choose an enrolled class, and marks that class", async () => {
        const user = userEvent.setup();
        mockData.lookupStudentClassesByQr = vi.fn(async () => ({
            member: { id: "m1", fullName: "Asha Kapoor", photoUrl: null },
            classes: [
                { id: "slot1", name: "Ballet" },
                { id: "slot2", name: "Jazz" },
            ],
        }));
        mockData.markRosterAttendance = vi.fn(async () => ({
            status: "ok",
            results: [{ memberId: "m1", status: "ok", attendanceStatus: "present" }],
        }));
        renderPage("/attendance?tab=mark");

        await user.click(await screen.findByRole("button", { name: "Mark by student QR" }));
        await user.click(screen.getByRole("button", { name: "Simulate student QR" }));
        expect(await screen.findByText("Student QR recognized")).toBeInTheDocument();
        expect(mockData.lookupStudentClassesByQr).toHaveBeenCalledWith("0123456789abcdef0123456789abcdef");
        await user.click(screen.getByRole("combobox", { name: "Class for scanned student" }));
        await user.click(await screen.findByRole("option", { name: "Jazz" }));
        await user.click(screen.getByRole("button", { name: "Mark present" }));

        await waitFor(() => {
            expect(mockData.markRosterAttendance).toHaveBeenCalledWith(expect.objectContaining({
                slotId: "slot2",
                marks: [{ memberId: "m1", status: "present" }],
            }));
        });
    });

    it("toggles an unsaved present selection off when clicked again", async () => {
        const user = userEvent.setup();
        mockData.getClassRoster = vi.fn(async () => ({
            students: [{
                memberId: "m1",
                fullName: "Asha Kapoor",
                enrolled: true,
                enrolledSlotIds: ["slot1"],
                attendanceStatus: null,
            }],
        }));
        renderPage("/attendance?tab=mark");

        expect(await screen.findByText("Asha Kapoor")).toBeInTheDocument();
        const present = screen.getByRole("button", { name: "Present" });
        await user.click(present);
        expect(screen.getByRole("button", { name: "Save (1)" })).toBeEnabled();
        await user.click(screen.getByRole("button", { name: "Present" }));
        expect(screen.getByRole("button", { name: "Save" })).toBeDisabled();
        expect(mockData.markRosterAttendance).not.toHaveBeenCalled();
    });

    it("removes a saved class attendance when its status tick is clicked", async () => {
        const user = userEvent.setup();
        mockData.getClassRoster = vi.fn(async () => ({
            date: new Date().toISOString().slice(0, 10),
            students: [{
                memberId: "m1",
                fullName: "Asha Kapoor",
                enrolled: true,
                enrolledSlotIds: ["slot2"],
                attendanceStatus: "present",
            }],
        }));
        renderPage("/attendance?tab=mark");

        expect(await screen.findByText("Asha Kapoor")).toBeInTheDocument();
        await user.click(screen.getByRole("button", { name: "Remove attendance for Asha Kapoor" }));

        await waitFor(() => {
            expect(mockData.markRosterAttendance).toHaveBeenCalledWith(expect.objectContaining({
                slotId: "slot2",
                marks: [expect.objectContaining({ memberId: "m1", status: null })],
            }));
        });
    });

    it("filters the Mark Attendance roster by trainer name", async () => {
        const user = userEvent.setup();
        renderPage("/attendance?tab=mark");

        expect(await screen.findByText("Asha Kapoor")).toBeInTheDocument();
        await user.selectOptions(screen.getAllByRole("combobox", { name: "Trainer" })[0], "Neha Shah");

        expect(screen.getByText("Riya Shah")).toBeInTheDocument();
        expect(screen.queryByText("Asha Kapoor")).not.toBeInTheDocument();
    });

    it("loads every active slot when the Slot filter is set to All", async () => {
        const user = userEvent.setup();
        renderPage("/attendance?tab=mark");

        expect(await screen.findByText("Asha Kapoor")).toBeInTheDocument();
        await user.selectOptions(screen.getByRole("combobox", { name: "Slot" }), "all");

        await waitFor(() => expect(mockData.getClassRoster).toHaveBeenCalledTimes(3));
        expect(mockData.getClassRoster).toHaveBeenCalledWith("slot1", expect.any(String));
        expect(mockData.getClassRoster).toHaveBeenCalledWith("slot2", expect.any(String));
    });

    it("paginates the Mark Attendance roster", async () => {
        const user = userEvent.setup();
        mockData.getClassRoster = vi.fn(async () => ({
            students: Array.from({ length: 25 }, (_, index) => ({
                memberId: `m${index + 1}`,
                fullName: `Student ${index + 1}`,
                enrolled: true,
            })),
        }));
        renderPage("/attendance?tab=mark");

        expect(await screen.findByText("Student 1")).toBeInTheDocument();
        expect(screen.queryByText("Student 21")).not.toBeInTheDocument();
        await user.click(screen.getByRole("button", { name: "Next students" }));

        expect(screen.getByText("Student 21")).toBeInTheDocument();
        expect(screen.queryByText("Student 1")).not.toBeInTheDocument();
    });

    it("paginates the View All student register", async () => {
        const user = userEvent.setup();
        mockData.listAllMembers = vi.fn(async () => Array.from({ length: 25 }, (_, index) => ({
            id: `m${index + 1}`,
            fullName: `Student ${String(index + 1).padStart(2, "0")}`,
            status: "active",
        })));
        mockData.listAttendance = vi.fn(async ({ page, pageSize }) => ({
            items: [],
            total: 0,
            page,
            pageSize,
        }));
        renderPage();

        expect(await screen.findByText("Student 01")).toBeInTheDocument();
        expect(screen.getByText("Showing 1–20 of 25 students")).toBeInTheDocument();
        const studentRegister = within(screen.getByText("Student register").closest('[data-slot="card"]'));
        expect(studentRegister.queryByText("Student 21")).not.toBeInTheDocument();
        await user.click(screen.getByRole("button", { name: "Next View All page" }));

        expect(studentRegister.getByText("Student 21")).toBeInTheDocument();
        expect(studentRegister.queryByText("Student 01")).not.toBeInTheDocument();
    });

    it("filters the View All register in place when a status card is clicked", async () => {
        const user = userEvent.setup();
        renderPage();

        expect(await screen.findByText("Riya Shah")).toBeInTheDocument();
        const studentRegister = within(screen.getByText("Student register").closest('[data-slot="card"]'));
        const presentCard = screen.getByRole("button", { name: "Show present attendance" });
        await user.click(presentCard);

        expect(presentCard).toHaveAttribute("aria-pressed", "true");
        expect(studentRegister.getByText("Asha Kapoor")).toBeInTheDocument();
        expect(studentRegister.queryByText("Riya Shah")).not.toBeInTheDocument();
        expect(studentRegister.getByText("Showing present students")).toBeInTheDocument();
    });

    it("paginates the Slot Attendance register", async () => {
        const user = userEvent.setup();
        const records = Array.from({ length: 25 }, (_, index) => ({
            id: `a${index + 1}`,
            memberId: `m${index + 1}`,
            memberName: `Student ${index + 1}`,
            attendanceStatus: "present",
        }));
        mockData.listAttendance = vi.fn(async ({ page, pageSize }) => ({
            items: records.slice((page - 1) * pageSize, page * pageSize),
            total: records.length,
            page,
            pageSize,
        }));
        renderPage("/attendance?tab=view");

        expect(await screen.findByText("Student 1")).toBeInTheDocument();
        expect(screen.queryByText("Student 21")).not.toBeInTheDocument();
        await user.click(screen.getByRole("button", { name: "Next attendance page" }));

        expect(screen.getByText("Student 21")).toBeInTheDocument();
        expect(screen.queryByText("Student 1")).not.toBeInTheDocument();
    });

    it("shows attendance records only for the selected slot", async () => {
        const user = userEvent.setup();
        mockData.listAttendance = vi.fn(async () => ({
            items: [
                { id: "a1", memberId: "m1", memberName: "Asha Kapoor", attendanceStatus: "present", classSlotId: "slot1", classTag: "Dance" },
                { id: "a2", memberId: "m2", memberName: "Riya Shah", attendanceStatus: "present", classSlotId: "slot2", classTag: "Art" },
            ],
            total: 2,
            page: 1,
            pageSize: 100,
        }));
        renderPage("/attendance?tab=view");

        expect(await screen.findByText("Asha Kapoor")).toBeInTheDocument();
        expect(screen.getByText("Riya Shah")).toBeInTheDocument();
        await user.selectOptions(screen.getByRole("combobox", { name: "Class Slot" }), "slot1");

        expect(screen.getByText("Asha Kapoor")).toBeInTheDocument();
        expect(screen.queryByText("Riya Shah")).not.toBeInTheDocument();
    });

    it("filters Slot Attendance by class as well as by slot", async () => {
        const user = userEvent.setup();
        mockData.listClassSlots = vi.fn(async () => [{
            id: "slot1",
            name: "Dance · Ballet",
            isActive: true,
            startTime: "09:00",
            endTime: "10:00",
        }, {
            id: "slot2",
            name: "Art · Drawing",
            isActive: true,
            startTime: "18:00",
            endTime: "19:00",
        }]);
        mockData.listAttendance = vi.fn(async () => ({
            items: [
                { id: "a1", memberId: "m1", memberName: "Asha Kapoor", attendanceStatus: "present", classSlotId: "slot1" },
                { id: "a2", memberId: "m2", memberName: "Riya Shah", attendanceStatus: "present", classSlotId: "slot2" },
            ],
            total: 2,
            page: 1,
            pageSize: 100,
        }));
        renderPage("/attendance?tab=view");

        expect(await screen.findByText("Asha Kapoor")).toBeInTheDocument();
        expect(screen.getByText("Riya Shah")).toBeInTheDocument();
        expect(within(screen.getByText("Asha Kapoor").closest("tr")).getByText("Dance")).toBeInTheDocument();
        expect(within(screen.getByText("Riya Shah").closest("tr")).getByText("Art")).toBeInTheDocument();
        await screen.findByRole("option", { name: "Dance", exact: true });
        await user.selectOptions(screen.getByRole("combobox", { name: "Class" }), "Dance");

        expect(screen.getByText("Asha Kapoor")).toBeInTheDocument();
        expect(screen.queryByText("Riya Shah")).not.toBeInTheDocument();
    });

    it("searches attendance history and exports only matching records to CSV", async () => {
        const user = userEvent.setup();
        const records = [
            { id: "a1", memberId: "m1", memberName: "Asha Kapoor", status: "checked_in", checkIn: "2026-11-18T09:00:00.000Z", method: "qr" },
            { id: "a2", memberId: "m2", memberName: "Riya Shah", status: "checked_in", checkIn: "2026-11-18T10:00:00.000Z", method: "manual" },
        ];
        mockData.listAttendance = vi.fn(async ({ page, pageSize, search }) => {
            const matchingRecords = records.filter((record) => !search ||
                `${record.memberName} ${record.memberId}`.toLowerCase().includes(search.toLowerCase()));
            return {
                items: matchingRecords.slice((page - 1) * pageSize, page * pageSize),
                total: matchingRecords.length,
                page,
                pageSize,
            };
        });
        renderPage("/attendance?tab=history&from=2026-11-18&to=2026-11-18");

        expect(await screen.findByText("Asha Kapoor")).toBeInTheDocument();
        await user.type(screen.getByRole("textbox", { name: "Search student" }), "Riya");

        await waitFor(() => {
            expect(screen.getByText("Riya Shah")).toBeInTheDocument();
            expect(screen.queryByText("Asha Kapoor")).not.toBeInTheDocument();
        });
        await user.click(screen.getByRole("button", { name: "Export CSV" }));

        await waitFor(() => expect(mockDownloadCsv).toHaveBeenCalledTimes(1));
        expect(mockData.listAttendance).toHaveBeenCalledWith(expect.objectContaining({ search: "Riya" }));
        expect(mockToCsv.mock.calls[0][0].map((record) => record.memberName)).toEqual(["Riya Shah"]);
        expect(mockDownloadCsv.mock.calls[0][0]).toContain("search-Riya");
    });
});
