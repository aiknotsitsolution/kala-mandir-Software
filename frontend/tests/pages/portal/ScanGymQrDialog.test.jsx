import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ScanGymQrDialog } from "@/pages/portal/ScanGymQrDialog";

const TOKEN = "0123456789abcdef0123456789abcdef";
const { mockData, mockClasses, mockClassesState, mockOnScanDone, mockOnOpenChange } = vi.hoisted(() => ({
    mockData: {},
    mockClasses: [],
    mockClassesState: { loading: false, error: null },
    mockOnScanDone: vi.fn(),
    mockOnOpenChange: vi.fn(),
}));

vi.mock("@/auth/hooks", () => ({
    useData: () => mockData,
}));

vi.mock("@/hooks", () => ({
    useAsync: (query) => query.toString().includes("listMyClasses")
        ? { data: mockClasses, ...mockClassesState, reload: vi.fn() }
        : { data: { locationRequired: false }, loading: false, error: null, reload: vi.fn() },
}));

vi.mock("@/pages/attendance/CameraScanner", () => ({
    CameraScanner: ({ active, onDecoded }) => active
        ? <button type="button" onClick={() => onDecoded("PGS1:0123456789abcdef0123456789abcdef")}>Simulate shared QR scan</button>
        : null,
}));

describe("ScanGymQrDialog", () => {
    beforeEach(() => {
        mockClassesState.loading = false;
        mockClassesState.error = null;
    });

    it("waits for the student's confirmation before recording attendance", async () => {
        const user = userEvent.setup();
        mockClasses.splice(0, mockClasses.length);
        Object.assign(mockData, {
            gymScan: vi.fn(async () => ({ action: "check_in", message: "Attendance marked" })),
        });
        mockOnScanDone.mockReset();
        mockOnOpenChange.mockReset();

        render(<ScanGymQrDialog open onOpenChange={mockOnOpenChange} onScanDone={mockOnScanDone}/>);
        await user.click(screen.getByRole("button", { name: "Simulate shared QR scan" }));

        expect(await screen.findByText("Your attendance will be recorded only after you confirm below.")).toBeInTheDocument();
        expect(mockData.gymScan).not.toHaveBeenCalled();

        await user.click(screen.getByRole("button", { name: "Mark attendance" }));

        expect(mockData.gymScan).toHaveBeenCalledWith(TOKEN, null);
        expect(mockOnScanDone).toHaveBeenCalledWith({ action: "check_in", message: "Attendance marked" });
        expect(mockOnOpenChange).toHaveBeenCalledWith(false);
    });

    it("shows a confirmation button for a printed QR link without auto-marking", async () => {
        mockClasses.splice(0, mockClasses.length);
        Object.assign(mockData, {
            gymScan: vi.fn(async () => ({ action: "check_in", message: "Attendance marked" })),
        });
        render(<ScanGymQrDialog open initialToken={TOKEN} onOpenChange={mockOnOpenChange}/>);

        expect(await screen.findByRole("button", { name: "Mark attendance" })).toBeInTheDocument();
        expect(mockData.gymScan).not.toHaveBeenCalled();
    });

    it("shows only the checkout action for a student already inside the studio", async () => {
        const user = userEvent.setup();
        mockClassesState.error = "Unable to load classes";
        mockClasses.splice(0, mockClasses.length,
            {
                enrollment: { status: "enrolled" },
                class: { id: "slot-kathak", kind: "recurring", name: "Kathak" },
            },
            {
                enrollment: { status: "enrolled" },
                class: { id: "slot-bharatanatyam", kind: "recurring", name: "Bharatanatyam" },
            },
        );
        Object.assign(mockData, {
            gymScan: vi.fn(async () => ({ action: "check_out", message: "Checked out" })),
        });
        mockOnScanDone.mockReset();
        mockOnOpenChange.mockReset();

        render(<ScanGymQrDialog open initialToken={TOKEN} isCheckedIn onOpenChange={mockOnOpenChange} onScanDone={mockOnScanDone}/>);

        expect(await screen.findByRole("button", { name: "Check out" })).toBeInTheDocument();
        expect(screen.queryByRole("button", { name: "Mark attendance" })).not.toBeInTheDocument();
        expect(screen.queryByRole("radio")).not.toBeInTheDocument();

        await user.click(screen.getByRole("button", { name: "Check out" }));

        expect(mockData.gymScan).toHaveBeenCalledWith(TOKEN, null);
        expect(mockOnScanDone).toHaveBeenCalledWith({ action: "check_out", message: "Checked out" });
        expect(mockOnOpenChange).toHaveBeenCalledWith(false);
    });

    it("requires a student with multiple classes to choose which class to mark", async () => {
        const user = userEvent.setup();
        mockClasses.splice(0, mockClasses.length,
            {
                enrollment: { status: "enrolled" },
                class: { id: "slot-kathak", kind: "recurring", name: "Kathak" },
            },
            {
                enrollment: { status: "enrolled" },
                class: { id: "slot-bharatanatyam", kind: "recurring", name: "Bharatanatyam" },
            },
        );
        Object.assign(mockData, {
            gymScan: vi.fn(async () => ({ action: "check_in", message: "Attendance marked" })),
        });

        render(<ScanGymQrDialog open initialToken={TOKEN} onOpenChange={mockOnOpenChange}/>);

        const markButton = await screen.findByRole("button", { name: "Mark attendance" });
        expect(screen.getAllByRole("radio")).toHaveLength(2);
        expect(markButton).toBeDisabled();

        await user.click(screen.getByRole("radio", { name: "Bharatanatyam" }));
        expect(markButton).toBeEnabled();
        await user.click(markButton);

        expect(mockData.gymScan).toHaveBeenCalledWith(TOKEN, null, "slot-bharatanatyam");
    });
});
