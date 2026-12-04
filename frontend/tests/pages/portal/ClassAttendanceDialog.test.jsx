import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ClassAttendanceDialog } from "@/pages/portal/ClassAttendanceDialog";

const { mockData, mockClasses, mockOnOpenChange } = vi.hoisted(() => ({
    mockData: {},
    mockClasses: [],
    mockOnOpenChange: vi.fn(),
}));

vi.mock("@/auth/AuthProvider", () => ({
    useData: () => mockData,
}));

vi.mock("@/hooks", () => ({
    useAsync: () => ({ data: mockClasses, loading: false, error: null, reload: vi.fn() }),
}));

vi.mock("sonner", () => ({
    toast: { success: vi.fn(), error: vi.fn() },
}));

describe("ClassAttendanceDialog", () => {
    beforeEach(() => {
        mockOnOpenChange.mockReset();
        mockClasses.splice(0, mockClasses.length,
            {
                enrollment: { status: "enrolled" },
                class: { id: "slot-kathak", kind: "recurring", name: "Kathak", trainerName: "Asha" },
            },
            {
                enrollment: { status: "enrolled" },
                class: { id: "slot-bharatanatyam", kind: "recurring", name: "Bharatanatyam" },
            },
        );
        mockData.markMyClassAttendance = vi.fn(async () => ({ className: "Bharatanatyam" }));
    });

    it("requires a student with multiple classes to select one before marking", async () => {
        const user = userEvent.setup();
        render(<ClassAttendanceDialog open onOpenChange={mockOnOpenChange}/>);

        const markButton = screen.getByRole("button", { name: "Mark attendance" });
        expect(markButton).toBeDisabled();
        expect(screen.getAllByRole("radio")).toHaveLength(2);

        await user.click(screen.getByRole("radio", { name: /Bharatanatyam/ }));
        expect(markButton).toBeEnabled();
        await user.click(markButton);

        await waitFor(() => {
            expect(mockData.markMyClassAttendance).toHaveBeenCalledWith("slot-bharatanatyam");
        });
        expect(mockOnOpenChange).toHaveBeenCalledWith(false);
    });

    it("automatically selects the only active enrolled class", async () => {
        const user = userEvent.setup();
        mockClasses.splice(0, mockClasses.length, mockClasses[0]);
        render(<ClassAttendanceDialog open onOpenChange={mockOnOpenChange}/>);

        const markButton = screen.getByRole("button", { name: "Mark attendance" });
        await waitFor(() => expect(markButton).toBeEnabled());
        await user.click(markButton);

        expect(mockData.markMyClassAttendance).toHaveBeenCalledWith("slot-kathak");
    });
});
