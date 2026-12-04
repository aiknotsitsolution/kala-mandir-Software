import { useEffect, useMemo, useState } from "react";
import { Loader2Icon } from "lucide-react";
import { toast } from "sonner";
import { useData } from "@/auth/AuthProvider";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useAsync } from "@/hooks";

export function ClassAttendanceDialog({ open, onOpenChange }) {
    const data = useData();
    const [selectedClassId, setSelectedClassId] = useState("");
    const [saving, setSaving] = useState(false);
    const classes = useAsync(() => data.listMyClasses(), [data], { enabled: open });
    const enrolledClasses = useMemo(() => (classes.data ?? []).filter((item) => item?.enrollment?.status === "enrolled"
        && item?.class?.kind === "recurring"
        && item?.class?.id), [classes.data]);

    useEffect(() => {
        setSelectedClassId(open && enrolledClasses.length === 1 ? enrolledClasses[0].class.id : "");
    }, [open, enrolledClasses]);

    const handleMarkAttendance = async () => {
        if (!selectedClassId || saving)
            return;
        setSaving(true);
        try {
            const result = await data.markMyClassAttendance(selectedClassId);
            if (result?.status === "rejected") {
                toast.error(result?.message ?? "Attendance could not be marked.");
                return;
            }
            const selectedClass = enrolledClasses.find((item) => item.class.id === selectedClassId)?.class;
            toast.success(`Attendance marked${selectedClass?.name ? ` for ${selectedClass.name}` : ""}.`);
            onOpenChange(false);
        }
        catch (error) {
            toast.error(error instanceof Error ? error.message : "Unable to mark attendance.");
        }
        finally {
            setSaving(false);
        }
    };

    return (<Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Mark class attendance</DialogTitle>
          <DialogDescription>Select the class you attended. Attendance can be marked any time, regardless of its scheduled slot.</DialogDescription>
        </DialogHeader>

        {classes.loading && !classes.data ? (
          <div className="flex items-center justify-center py-6" role="status">
            <Loader2Icon className="size-5 animate-spin"/>
            <span className="sr-only">Loading classes</span>
          </div>
        ) : classes.error && !classes.data ? (
          <div className="space-y-3">
            <p className="text-sm text-destructive">{classes.error}</p>
            <Button type="button" variant="outline" onClick={classes.reload}>Try again</Button>
          </div>
        ) : enrolledClasses.length === 0 ? (
          <p className="text-sm text-muted-foreground">You don’t have any active class enrollments.</p>
        ) : (
          <fieldset className="space-y-2" disabled={saving}>
            <legend className="mb-2 text-sm font-medium">Choose a class</legend>
            {enrolledClasses.map(({ class: itemClass }) => (
              <label key={itemClass.id} className="flex cursor-pointer items-start gap-3 rounded-md border p-3 hover:bg-accent/50">
                <input
                  type="radio"
                  name="class-attendance"
                  value={itemClass.id}
                  checked={selectedClassId === itemClass.id}
                  onChange={() => setSelectedClassId(itemClass.id)}
                  aria-label={itemClass.name}
                  className="mt-1 accent-primary"
                />
                <span>
                  <span className="block text-sm font-medium">{itemClass.name}</span>
                  {itemClass.trainerName ? <span className="block text-xs text-muted-foreground">{itemClass.trainerName}</span> : null}
                </span>
              </label>
            ))}
          </fieldset>
        )}

        <Button
          type="button"
          onClick={handleMarkAttendance}
          disabled={!selectedClassId || saving || classes.loading}
        >
          {saving ? <Loader2Icon className="size-4 animate-spin"/> : null}
          {saving ? "Marking attendance…" : "Mark attendance"}
        </Button>
      </DialogContent>
    </Dialog>);
}
