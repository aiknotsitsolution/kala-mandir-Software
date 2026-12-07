import { useEffect, useMemo, useRef, useState } from "react";
import { CheckCircle2Icon, Loader2Icon, QrCodeIcon } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { CameraScanner } from "@/pages/attendance/CameraScanner";
import { useData } from "@/auth/hooks";
import { useAsync } from "@/hooks";
import { getCurrentCoords } from "@/lib/geo";
import { parseQrPayload } from "@/lib/qr";

/**
 * Scanning only prepares the shared gym token; attendance is recorded after the
 * student confirms with the button. The server resolves their member ID.
 */
export function ScanGymQrDialog({ open, initialToken = null, isCheckedIn = false, onOpenChange, onScanDone }) {
    const data = useData();
    const [attempt, setAttempt] = useState(0);
    const [status, setStatus] = useState({ state: "starting" });
    const [scannedToken, setScannedToken] = useState(initialToken);
    const [selectedClassId, setSelectedClassId] = useState("");
    const busyRef = useRef(false);
    const lastRef = useRef({ text: "", at: 0 });
    const gym = useAsync(() => (open ? data.getGymFresh() : Promise.resolve(null)), [data, open]);
    const myClasses = useAsync(() => data.listMyClasses(), [data], { enabled: open });
    const enrolledClasses = useMemo(
        () => (Array.isArray(myClasses.data) ? myClasses.data : []).filter((item) =>
            item?.enrollment?.status === "enrolled"
            && item?.class?.kind === "recurring"
            && item?.class?.id),
        [myClasses.data],
    );

    useEffect(() => {
        setScannedToken(open ? initialToken : null);
        setSelectedClassId("");
        lastRef.current = { text: "", at: 0 };
        if (!open) setStatus({ state: "starting" });
    }, [open, initialToken]);

    useEffect(() => {
        setSelectedClassId(!isCheckedIn && enrolledClasses.length === 1 ? enrolledClasses[0].class.id : "");
    }, [scannedToken, enrolledClasses, isCheckedIn]);

    const handleDecoded = (text) => {
        const now = Date.now();
        if (busyRef.current || (lastRef.current.text === text && now - lastRef.current.at < 2500))
            return;
        lastRef.current = { text, at: now };
        const token = parseQrPayload(text);
        if (!token) {
            toast.error("That is not a valid studio QR code.");
            setAttempt((value) => value + 1);
            return;
        }
        setScannedToken(token);
        setStatus({ state: "ready" });
    };

    const handleConfirmAttendance = async () => {
        if (!scannedToken
            || busyRef.current
            || (!isCheckedIn && (myClasses.loading
                || myClasses.error
                || (enrolledClasses.length > 0 && !selectedClassId))))
            return;
        busyRef.current = true;
        setStatus({ state: "marking" });
        try {
            let coords = null;
            if (!isCheckedIn && gym.data?.locationRequired) {
                setStatus({ state: "locating" });
                coords = await getCurrentCoords();
            }
            const result = !isCheckedIn && selectedClassId
                ? await data.gymScan(scannedToken, coords, selectedClassId)
                : await data.gymScan(scannedToken, coords);
            toast.success(result.message ?? (result.action === "check_out" ? "Checked out." : "Attendance marked."));
            onScanDone?.(result);
            onOpenChange(false);
        }
        catch (error) {
            toast.error(error instanceof Error ? error.message : "Unable to record attendance.");
            setStatus({ state: "ready" });
        }
        finally {
            busyRef.current = false;
        }
    };

    const marking = status.state === "marking" || status.state === "locating";

    return (<Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Scan the studio QR</DialogTitle>
          <DialogDescription>
            {scannedToken
              ? `QR scanned. Tap ${isCheckedIn ? "Check out" : "Mark attendance"} to confirm; scanning alone does not record anything.`
              : "Point your camera at the single printed QR at the front desk."}
          </DialogDescription>
        </DialogHeader>

        {scannedToken ? (
          <div className="space-y-4 rounded-xl border border-primary/25 bg-primary/[0.04] p-4 text-center">
            <span className="mx-auto flex size-12 items-center justify-center rounded-full bg-primary/10 text-primary">
              <QrCodeIcon className="size-6"/>
            </span>
            <div className="space-y-1">
              <p className="text-sm font-semibold">Studio QR scanned</p>
              <p className="text-xs text-muted-foreground">
                {isCheckedIn
                  ? "Your check-out will be recorded only after you confirm below."
                  : "Your attendance will be recorded only after you confirm below."}
              </p>
            </div>
            {isCheckedIn ? null : myClasses.loading ? (
              <p role="status" className="text-sm text-muted-foreground">Loading your enrolled classes…</p>
            ) : myClasses.error ? (
              <div role="alert" className="space-y-2 text-sm text-destructive">
                <p>{myClasses.error}</p>
                <Button type="button" variant="outline" onClick={myClasses.reload}>Try again</Button>
              </div>
            ) : enrolledClasses.length > 1 ? (
              <fieldset className="space-y-2 text-left">
                <legend className="mb-1 text-sm font-medium">Which class are you attending?</legend>
                {enrolledClasses.map(({ class: itemClass }) => (
                  <label key={itemClass.id} className="flex cursor-pointer items-center gap-3 rounded-md border p-3">
                    <input
                      type="radio"
                      name="studio-qr-class"
                      value={itemClass.id}
                      checked={selectedClassId === itemClass.id}
                      onChange={() => setSelectedClassId(itemClass.id)}
                      aria-label={itemClass.name}
                      disabled={marking}
                      className="accent-primary"
                    />
                    <span className="text-sm">{itemClass.name}</span>
                  </label>
                ))}
              </fieldset>
            ) : enrolledClasses.length === 1 ? (
              <p className="text-sm text-muted-foreground">
                Class selected: <span className="font-medium text-foreground">{enrolledClasses[0].class.name}</span>
              </p>
            ) : (
              <p className="text-xs text-muted-foreground">No active class enrollment found. You can still check in to the studio.</p>
            )}
            <div className="flex flex-col gap-2">
              <Button
                type="button"
                onClick={handleConfirmAttendance}
                disabled={marking || (!isCheckedIn && (myClasses.loading || Boolean(myClasses.error) || (enrolledClasses.length > 0 && !selectedClassId)))}
              >
                {marking ? <Loader2Icon className="size-4 animate-spin"/> : <CheckCircle2Icon className="size-4"/>}
                {status.state === "locating"
                  ? "Getting your location…"
                  : marking
                    ? (isCheckedIn ? "Checking out…" : "Marking attendance…")
                    : isCheckedIn
                      ? "Check out"
                      : "Mark attendance"}
              </Button>
              <Button
                type="button"
                variant="outline"
                onClick={() => {
                    setScannedToken(null);
                    setSelectedClassId("");
                    lastRef.current = { text: "", at: 0 };
                    setAttempt((value) => value + 1);
                    setStatus({ state: "starting" });
                }}
                disabled={marking}
              >
                Scan again
              </Button>
            </div>
          </div>
        ) : (
          <>
            <CameraScanner
              active={open}
              attempt={attempt}
              onDecoded={handleDecoded}
              onStatus={setStatus}
              className="aspect-auto h-[68dvh] max-h-[520px] min-h-[300px]"
              qrboxSize={320}
            />
            <p className="text-center text-xs text-muted-foreground">
              {status.state === "starting" ? (<span className="inline-flex items-center gap-1.5">
                  <Loader2Icon className="size-3.5 animate-spin"/> Starting camera…
                </span>) : status.state === "scanning" ? ("Point at the front-desk QR — hold steady") : status.state === "error" ? (status.message) : (" ")}
            </p>
          </>
        )}
      </DialogContent>
    </Dialog>);
}
