import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { toast } from "sonner";
import { format } from "date-fns";
import {
    CalendarIcon,
    ActivityIcon,
    CheckCircle2Icon,
    CheckIcon,
    ChevronDownIcon,
    ChevronLeftIcon,
    ChevronRightIcon,
    ClipboardCheckIcon,
    DownloadIcon,
    EyeIcon,
    GaugeIcon,
    HistoryIcon,
    Loader2Icon,
    ListIcon,
    PencilIcon,
    PieChartIcon,
    QrCodeIcon,
    SaveIcon,
    SearchIcon,
    UsersIcon,
    XCircleIcon,
    XIcon,
} from "lucide-react";
import { Bar, BarChart, CartesianGrid, Cell, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { SmartImage } from "@/components/shared/SmartImage";
import { EmptyState, ErrorState, Skeleton } from "@/components/shared/States";
import { useAuth, useData } from "@/auth/hooks";
import { useAsync, useDebounced } from "@/hooks";
import { subscribeLiveNotification } from "@/lib/liveBus";
import { downloadCsv, toCsv } from "@/lib/csv";
import { PAYMENT_METHOD_LABELS, formatDateTime, titleCase } from "@/lib/format";
import { can } from "@/lib/permissions";
import { SLOT_GROUPS, groupSlotsByTime, slotGroupOf } from "@/lib/slots";
import { cn } from "@/lib/utils";
import { parseQrPayload } from "@/lib/qr";
import { CameraScanner } from "./CameraScanner";
import { AttendanceCorrectionDialog } from "./AttendanceCorrectionDialog";
import { AttendanceHistoryContent } from "./AttendanceHistoryPage";

/** Status → label, dot colour, chip classes. */
const STATUS_META = {
    present: { label: "Present", short: "P", dot: "bg-success", chip: "border-success/40 bg-success/15 text-success dark:text-success", activeText: "text-success", activeRing: "border-success bg-success", hover: "hover:border-success/40 hover:bg-success/5 hover:text-success", tick: "border-success/40 bg-success/10 text-success", tickDot: "bg-success" },
    late: { label: "Late", short: "L", dot: "bg-amber-500", chip: "border-amber-500/40 bg-amber-500/15 text-amber-600 dark:text-amber-400", activeText: "text-amber-600 dark:text-amber-400", activeRing: "border-amber-500 bg-amber-500", hover: "hover:border-amber-500/40 hover:bg-amber-500/5 hover:text-amber-600 dark:hover:text-amber-400", tick: "border-amber-500/40 bg-amber-500/10 text-amber-600 dark:text-amber-400", tickDot: "bg-amber-500" },
    absent: { label: "Absent", short: "A", dot: "bg-destructive", chip: "border-destructive/40 bg-destructive/15 text-destructive dark:text-destructive-foreground", activeText: "text-destructive", activeRing: "border-destructive bg-destructive", hover: "hover:border-destructive/40 hover:bg-destructive/5 hover:text-destructive", tick: "border-destructive/40 bg-destructive/10 text-destructive", tickDot: "bg-destructive" },
    leave: { label: "Leave", short: "L", dot: "bg-amber-500", chip: "border-amber-500/40 bg-amber-500/15 text-amber-600 dark:text-amber-400", activeText: "text-amber-600 dark:text-amber-400", activeRing: "border-amber-500 bg-amber-500", hover: "hover:border-amber-500/40 hover:bg-amber-500/5 hover:text-amber-600 dark:hover:text-amber-400", tick: "border-amber-500/40 bg-amber-500/10 text-amber-600 dark:text-amber-400", tickDot: "bg-amber-500" },
    holiday: { label: "Holiday", short: "H", dot: "bg-sky-500", chip: "border-sky-500/40 bg-sky-500/15 text-sky-600 dark:text-sky-400", activeText: "text-sky-600 dark:text-sky-400", activeRing: "border-sky-500 bg-sky-500", hover: "hover:border-sky-500/40 hover:bg-sky-500/5 hover:text-sky-600 dark:hover:text-sky-400", tick: "border-sky-500/40 bg-sky-500/10 text-sky-600 dark:text-sky-400", tickDot: "bg-sky-500" },
};
const STATUS_ORDER = ["present", "absent", "leave", "holiday"];
const ATTENDANCE_PAGE_SIZE = 20;
const MARK_PAGE_SIZE = ATTENDANCE_PAGE_SIZE;
const VIEW_ALL_STATUS_META = [
    { key: "present", label: "Present", color: "var(--chart-1)" },
    { key: "late", label: "Late", color: "var(--chart-2)" },
    { key: "absent", label: "Absent", color: "var(--destructive)" },
    { key: "leave", label: "Leave", color: "var(--chart-3)" },
    { key: "holiday", label: "Holiday", color: "var(--chart-4)" },
    { key: "unmarked", label: "Not marked", color: "var(--muted-foreground)" },
];

function StatusChip({ status }) {
    const meta = STATUS_META[status];
    if (!status) return <Badge variant="outline">Not marked</Badge>;
    if (!meta) return <Badge variant="outline">—</Badge>;
    return (<Badge variant="outline" className={cn("gap-1 font-medium tabular-nums", meta.chip)}>
      <span className={cn("size-2 shrink-0 rounded-full", meta.dot)}/>
      {meta.short}
    </Badge>);
}

/** Reference-style saved-status chip: a filled tick-circle with the letter
 *  ("⓿ P" / "⓿ A") beside it. Purely presentational — the caller attaches
 *  the click handler (usually "start editing"). */
function StatusTick({ status }) {
    const meta = STATUS_META[status];
    if (!meta) return <Badge variant="outline">—</Badge>;
    return (<span className={cn("inline-flex items-center gap-1 rounded-full border px-1.5 py-0.5 text-xs tabular-nums sm:gap-1.5 sm:px-2.5 sm:py-1 sm:font-bold sm:text-[13px]", meta.tick)}>
      <span className={cn("inline-flex size-3.5 shrink-0 items-center justify-center rounded-full text-white sm:size-4", meta.tickDot)}>
        <CheckIcon className="size-2 sm:size-2.5" strokeWidth={3}/>
      </span>
      {meta.short}
    </span>);
}

/** Latest payment method chip (Cash / UPI / …). */
function PaymentChip({ method }) {
    if (!method) return <span className="text-xs text-muted-foreground">—</span>;
    return (<span className="rounded-full border border-border/70 bg-secondary px-2 py-0.5 text-xs text-muted-foreground">
      {PAYMENT_METHOD_LABELS[method] ?? titleCase(method)}
    </span>);
}

/** Mark-tab roster fields (Slot · Time · Date · Search), shared by both
 *  layouts of the redesigned mobile view:
 *  - variant="chip": phones only — a compact wrapping pill row placed under
 *    the tab bar (slot-group chip, time chip, clickable date chip, search
 *    field), then the roster flows as plain student cards.
 *  - variant="inline": sm+ toolbar row — unchanged desktop flow, h-8 fields. */
function SlotFilters({ variant, slotsLoading, activeSlots, slotGroup, slotPick, markDate, studentQuery, trainerFilter, trainerOptions, hasUnassignedTrainer, groupedSlots, currentGroupSlots, onSlotGroup, onSlotPick, onDate, onSearch, onTrainerChange }) {
    const chip = variant === "chip";
    const disabled = slotsLoading || activeSlots.length === 0;
    const groupOpts = (<>
      <option value="all">{chip ? "All" : "Slot: All"}</option>
      {SLOT_GROUPS.map((group) => {
        const gs = groupedSlots[group.key] ?? [];
        // Distinct students enroled across the group's slots (not a
        // record/slot count — one student in 2 slots = 1).
        const students = distinctStudentsOf(gs);
        return (<option key={group.key} value={group.key} disabled={gs.length === 0}>
          {group.label.replace(/\s+Slots$/, "")}{gs.length === 0 ? " (none)" : ` (${students})`}
        </option>);
      })}
    </>);
    const timeOpts = (<>
      <option value="" disabled>Slot Timings</option>
      <option value="__all__">
        Select All ({distinctStudentsOf(currentGroupSlots)})
      </option>
      {slotGroup === "all"
        ? SLOT_GROUPS.map((group) => {
            const gs = groupedSlots[group.key] ?? [];
            if (gs.length === 0) return null;
            return (<optgroup key={group.key} label={group.label.replace(/\s+Slots$/, "")}>
              {gs.map((s) => (<option key={s.id} value={s.id}>
                {fmtSlotTime(s.startTime)} – {fmtSlotTime(s.endTime)} ({s.enrolledCount ?? 0})
              </option>))}
            </optgroup>);
          })
        : currentGroupSlots.map((s) => (<option key={s.id} value={s.id}>
            {fmtSlotTime(s.startTime)} – {fmtSlotTime(s.endTime)} ({s.enrolledCount ?? 0})
          </option>))}
    </>);

    if (chip) {
      const pillCls = "h-8 w-full min-w-0 rounded-full border border-border/70 bg-secondary px-2 text-[11px] font-medium text-foreground outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-50 dark:bg-input/30";
      return (<div className="grid grid-cols-2 gap-2 sm:hidden">
        <span className="relative inline-flex">
          <select aria-label="Slot group" className={`${pillCls} appearance-none pr-6`} disabled={disabled} value={slotGroup} onChange={(e) => onSlotGroup(e.target.value)}>{groupOpts}</select>
          <ChevronDownIcon className="pointer-events-none absolute right-2 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground"/>
        </span>
        <span className="relative inline-flex">
          <select aria-label="Slot timing" className={`${pillCls} appearance-none pr-6`} disabled={disabled} value={slotPick} onChange={(e) => onSlotPick(e.target.value)}>{timeOpts}</select>
          <ChevronDownIcon className="pointer-events-none absolute right-2 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground"/>
        </span>
        <label className="relative inline-flex h-8 w-full cursor-pointer items-center gap-1.5 rounded-full border border-border/70 bg-secondary px-2 text-[11px] font-medium text-foreground" title="Change date">
          <CalendarIcon className="size-3.5 shrink-0 text-muted-foreground"/>
          <span className="truncate">{format(new Date(`${markDate}T00:00:00`), "d-M-yyyy")}</span>
          <input
            type="date"
            aria-label="Session date"
            value={markDate}
            onChange={(e) => { if (e.target.value) onDate(e.target.value); }}
            onClick={(e) => { try { e.currentTarget.showPicker(); } catch { /* older browsers: focused input still opens on click */ } }}
            className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
          />
        </label>
        <div className="relative h-8">
          <SearchIcon className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground"/>
          <Input aria-label="Search student" placeholder="Search" value={studentQuery} onChange={(e) => onSearch(e.target.value)} className="h-8 w-full rounded-full border-input bg-secondary pl-7 pr-2 text-[11px]"/>
        </div>
        <select aria-label="Trainer" className={`${pillCls} min-w-0`} value={trainerFilter} onChange={(e) => onTrainerChange(e.target.value)}>
          <option value="">All trainers</option>
          {trainerOptions.map((name) => <option key={name} value={name}>{name}</option>)}
          {hasUnassignedTrainer ? <option value="__no_trainer__">No trainer</option> : null}
        </select>
      </div>);
    }

    return (<div className="hidden sm:flex sm:w-auto sm:flex-wrap sm:items-center sm:gap-1.5">
      <select
        aria-label="Slot"
        className="h-8 w-auto rounded-md border border-input bg-transparent px-2 text-xs outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-50 dark:bg-input/30"
        disabled={disabled}
        value={slotGroup}
        onChange={(e) => onSlotGroup(e.target.value)}
      >
        {groupOpts}
      </select>
      <select
        aria-label="Slot Timings"
        className="h-8 w-auto rounded-md border border-input bg-transparent px-2 text-xs outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-50 dark:bg-input/30 sm:max-w-52"
        disabled={disabled}
        value={slotPick}
        onChange={(e) => onSlotPick(e.target.value)}
      >
        {timeOpts}
      </select>
      <Input aria-label="Session date" type="date" value={markDate} onChange={(e) => onDate(e.target.value)} className="h-8 w-36 rounded-md bg-background text-xs"/>
      <div className="relative w-40">
        <SearchIcon className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground"/>
        <Input aria-label="Search student" placeholder="Search student" value={studentQuery} onChange={(e) => onSearch(e.target.value)} className="h-8 w-full rounded-md border-input bg-background pl-7 text-xs"/>
      </div>
      <select
        aria-label="Trainer"
        className="h-8 w-auto max-w-44 rounded-md border border-input bg-transparent px-2 text-xs outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-50 dark:bg-input/30"
        value={trainerFilter}
        onChange={(e) => onTrainerChange(e.target.value)}
      >
        <option value="">All trainers</option>
        {trainerOptions.map((name) => <option key={name} value={name}>{name}</option>)}
        {hasUnassignedTrainer ? <option value="__no_trainer__">No trainer</option> : null}
      </select>
    </div>);
}

/** Paid-class quota chip for the register — "4 left".
 *  Colour rule: 4+ left green · 3–2 yellow · 1 or 0 red. Rounded pill corners. */
function ClassLeftChip({ quota }) {
    if (!quota) return <span className="text-xs text-muted-foreground">—</span>;
    const tone = quota.remaining >= 4
        ? "border-success/40 bg-success/15 text-success dark:text-success"
        : quota.remaining >= 2
            ? "border-amber-500/40 bg-amber-500/15 text-amber-600 dark:text-amber-400"
            : "border-red-500/40 bg-red-500/15 text-red-600 dark:text-red-400";
    return (<Badge variant="outline" className={cn("rounded-full font-semibold tabular-nums", tone)}>
      {quota.remaining} left
      {quota.exceeded > 0 ? ` · ${quota.exceeded} over` : ""}
    </Badge>);
}

/** A stat card for the header strip (Total Students / Present / Absent / Rate). */
function StatCard({ label, value, icon, tone }) {
    const tones = {
        neutral: "bg-primary/15 text-primary",
        present: "bg-success text-white",
        absent: "bg-destructive text-white",
        rate: "bg-info text-white",
    };
    return (<Card className="graphite-surface border-border/70 py-0">
      <CardContent className="flex items-center justify-between gap-1.5 px-2 py-1.5 sm:gap-2 sm:px-3 sm:py-2.5">
        <div className="min-w-0">
          <p className="truncate text-[9px] font-medium leading-tight tracking-wide text-muted-foreground sm:text-[10px]">{label}</p>
          <p className="text-base font-bold leading-tight tracking-tight tabular-nums sm:text-lg sm:font-semibold">{value}</p>
        </div>
        <span className={cn("flex size-5 shrink-0 items-center justify-center rounded-full sm:size-6 sm:rounded-md", tones[tone] ?? tones.neutral)}>
          {icon}
        </span>
      </CardContent>
    </Card>);
}

function AttendanceFilterCard({ label, value, hint, icon, tone, active, onClick }) {
    const tones = {
        neutral: "bg-primary/10 text-primary",
        present: "bg-success/10 text-success",
        absent: "bg-destructive/10 text-destructive",
        rate: "bg-info/10 text-info",
    };
    return (
      <button type="button" aria-label={`Show ${label.toLowerCase()} attendance`} aria-pressed={active} onClick={onClick} className="h-full rounded-xl text-left outline-none transition-transform hover:-translate-y-0.5 focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-background">
        <Card className={cn("graphite-surface h-full gap-0 border-border/70 py-0 transition-colors hover:border-primary/35", active && "border-primary/45 ring-1 ring-primary/20")}>
          <CardContent className="flex min-h-28 items-center justify-between gap-3 p-3.5 sm:p-4">
            <div className="min-w-0">
              <p className="truncate text-xs font-medium text-muted-foreground sm:text-sm">{label}</p>
              <p className="mt-1 text-2xl font-semibold tracking-tight tabular-nums sm:text-3xl">{value}</p>
              <p className="mt-1 truncate text-[10px] text-muted-foreground sm:text-xs">{hint}</p>
            </div>
            <span className={cn("flex size-10 shrink-0 items-center justify-center rounded-xl", tones[tone] ?? tones.neutral)}>
              {icon}
            </span>
          </CardContent>
        </Card>
      </button>
    );
}

const ymdOf = (d) => format(d, "yyyy-MM-dd");

async function listAllAttendance(data, range) {
    const pageSize = 100;
    const firstPage = await data.listAttendance({ ...range, page: 1, pageSize });
    const pageCount = Math.ceil(firstPage.total / firstPage.pageSize);
    if (pageCount <= 1) return firstPage;

    const remainingPages = await Promise.all(
        Array.from({ length: pageCount - 1 }, (_, index) =>
            data.listAttendance({ ...range, page: index + 2, pageSize: firstPage.pageSize })),
    );
    return {
        ...firstPage,
        items: [...firstPage.items, ...remainingPages.flatMap((page) => page.items)],
    };
}

/** "HH:mm" → minutes since midnight (NaN on junk). */
const toMin = (hhmm) => {
    const [h, m] = String(hhmm ?? "").split(":").map(Number);
    return Number.isFinite(h) && Number.isFinite(m) ? h * 60 + m : NaN;
};

/** Format a plain "HH:mm" studio time as "8:00 AM" (12-hour clock + AM/PM). */
function fmtSlotTime(hhmm) {
    const m = toMin(hhmm);
    if (!Number.isFinite(m)) return "";
    const h24 = Math.floor(m / 60);
    const mins = String(m % 60).padStart(2, "0");
    const h12 = h24 % 12 === 0 ? 12 : h24 % 12;
    return `${h12}:${mins} ${h24 < 12 ? "AM" : "PM"}`;
}

/** Distinct students across a list of slots (not a record count — a student
 *  enrolled in 2 slots = 1). Prefers the API's enrolledMemberIds, falls back
 *  to enrolment counts when the ids aren't shipped. */
const distinctStudentsOf = (list) => {
    const ids = new Set();
    let fallback = 0;
    for (const s of list) {
        if (Array.isArray(s?.enrolledMemberIds) && s.enrolledMemberIds.length > 0) {
            s.enrolledMemberIds.forEach((mid) => ids.add(String(mid)));
        } else {
            fallback += s?.enrolledCount ?? 0;
        }
    }
    return ids.size || fallback;
};

function attendanceClassName(row, slotsById) {
    const slotId = String(row.classSlotId ?? row.meta?.slotId ?? "");
    const slot = slotsById.get(slotId);
    const slotName = slot?.name ?? row.slotName ?? row.meta?.slotName;
    return row.classTag ?? slot?.classTag ?? row.meta?.classTag ?? row.meta?.className ??
        (slotName ? slotName.split("·")[0].trim() : null) ?? null;
}

/** Dot colour per time-of-day group, so a student's batch reads at a glance. */
const GROUP_DOT = {
    morning: "bg-amber-500",
    afternoon: "bg-orange-500",
    evening: "bg-sky-500",
};

/**
 * Pick the slot to preselect for marking: the one running RIGHT NOW,
 * else the next one to start later today, else the first active slot.
 * Returns null when there are no active slots.
 */
function pickLiveSlot(activeSlots, now = new Date()) {
    if (!activeSlots.length) return null;
    const weekday = now.getDay();
    const nowMin = now.getHours() * 60 + now.getMinutes();
    const today = activeSlots.filter((s) => Array.isArray(s.weekdays) && s.weekdays.includes(weekday));
    // Currently running: start <= now < end.
    const running = today.find((s) => toMin(s.startTime) <= nowMin && nowMin < toMin(s.endTime));
    if (running) return running;
    // Next to start today (after now).
    const upcoming = today
        .filter((s) => toMin(s.startTime) > nowMin)
        .sort((a, b) => toMin(a.startTime) - toMin(b.startTime));
    if (upcoming.length) return upcoming[0];
    return activeSlots[0];
}

const attendanceStatusKey = (date, memberId, slotId) => `${date}:${memberId}:${slotId}`;

export function AttendancePage() {
    const data = useData();
    const { session } = useAuth();
    const canCorrect = can(session?.profile.role, "attendance.correct");

    /* --------------------- tab state (all | mark | view | history) ------------ */
    const [searchParams, setSearchParams] = useSearchParams();
    const tabParam = searchParams.get("tab");
    const activeTab = tabParam === "mark" || tabParam === "view" || tabParam === "history" || tabParam === "all"
        ? tabParam
        : "all";
    const setTab = (value) => {
        const next = new URLSearchParams(searchParams);
        if (value === "all") next.delete("tab"); else next.set("tab", value);
        setSearchParams(next, { replace: true });
    };

    /* Mark-tab filter handlers — shared by the mobile grid and the sm+ toolbar. */
    const handleSlotGroup = (value) => {
        setSlotGroup(value);
        setSlotPick(value === "all" ? "__all__" : "");
    };
    const handleSlotPick = (value) => {
        if (value === "") { setSlotPick(""); return; }
        setSlotPick(value);
    };

    /* ------------------------------ header stats ----------------------------- */
    const [summaryDate] = useState(() => ymdOf(new Date()));
    const summary = useAsync(() => data.getClassDaySummary(summaryDate), [data, summaryDate]);

    /* ------------------------------ mark section ----------------------------- */
    const slots = useAsync(() => data.listClassSlots(), [data]);
    const activeSlots = useMemo(() => (slots.data ?? []).filter((s) => s.isActive), [slots.data]);

    // One two-level "Slot" dropdown (Morning / Afternoon / Evening → that
    // group's time slots). Only one group can be open at a time. Within it the
    // pick is either "__all__" (all slots in the selected group) or a slot id.
    const [slotGroup, setSlotGroup] = useState("all"); // "all"|"morning"|"afternoon"|"evening"
    const [slotPick, setSlotPick] = useState(""); // slotId | "__all__" | ""
    const [markDate, setMarkDate] = useState(() => ymdOf(new Date()));
    const [loadedQuery, setLoadedQuery] = useState(null); // { slotIds: [], date }
    const [studentsPage, setStudentsPage] = useState(1);

    const groupedSlots = useMemo(() => groupSlotsByTime(activeSlots, "startTime"), [activeSlots]);
    /* Two cascading dropdowns: "Slot" (All/Morning/Afternoon/Evening) and
       "Slot Timings" (that scope's time slots). */
    const currentGroupSlots = slotGroup === "all" ? activeSlots : (groupedSlots[slotGroup] ?? []);
    const activeGroup = slotGroup === "all" ? null : (SLOT_GROUPS.find((g) => g.key === slotGroup) ?? null);

    // Which class slots the current pick resolves to.
    const selectedSlotIds = useMemo(() => {
        if (!slotPick) return [];
        const list = slotGroup === "all" ? activeSlots : (groupedSlots[slotGroup] ?? []);
        if (slotPick === "__all__") return list.map((s) => s.id);
        return list.some((s) => s.id === slotPick) ? [slotPick] : [];
    }, [slotGroup, slotPick, groupedSlots, activeSlots]);
    const [statuses, setStatuses] = useState({}); // memberId -> attendance status (local, unsaved)
    const [savedStatuses, setSavedStatuses] = useState({}); // last persisted statuses
    const [selectedSlotByMember, setSelectedSlotByMember] = useState({});
    const [loadingSlotByMember, setLoadingSlotByMember] = useState({});
    const [qrDialogOpen, setQrDialogOpen] = useState(false);
    const [qrAttempt, setQrAttempt] = useState(0);
    const [qrCameraStatus, setQrCameraStatus] = useState({ state: "idle" });
    const [qrLookupLoading, setQrLookupLoading] = useState(false);
    const [qrSaving, setQrSaving] = useState(false);
    const [qrStudent, setQrStudent] = useState(null);
    const [qrClasses, setQrClasses] = useState([]);
    const [qrSlotIds, setQrSlotIds] = useState([]);
    const qrBusyRef = useRef(false);
    const lastQrRef = useRef({ text: "", at: 0 });
    const [savingId, setSavingId] = useState(null); // single-row save (edit mode)
    const [savingAll, setSavingAll] = useState(false); // bulk Save button
    const [editingId, setEditingId] = useState(null); // saved row being edited
    const [studentQuery, setStudentQuery] = useState("");
    const [trainerFilter, setTrainerFilter] = useState("");

    // Auto-select the live (or next) slot ONCE so the panel opens on whichever
    // class is running right now. A ref guard keeps it from re-picking after
    // the admin changes the selection.
    const autoPickedRef = useRef(false);
    useEffect(() => {
        if (activeTab !== "mark" || autoPickedRef.current || activeSlots.length === 0) return;
        const pick = pickLiveSlot(activeSlots);
        autoPickedRef.current = true;
        if (pick) {
            setSlotGroup(slotGroupOf(pick.startTime) ?? "morning");
            setSlotPick(pick.id);
        }
        // Only when Mark is first opened — never after a manual selection change.
    }, [activeSlots, activeTab]);

    // Load the roster automatically whenever the selection/date changes.
    const selectedKey = selectedSlotIds.join(",");
    useEffect(() => {
        if (!selectedKey) {
            setLoadedQuery(null);
            return;
        }
        setLoadedQuery({ slotIds: selectedKey.split(","), date: markDate });
    }, [selectedKey, markDate]);
    useEffect(() => {
        setStudentsPage(1);
    }, [selectedKey, markDate, studentQuery, trainerFilter]);

    // Combined roster: fetch every selected slot's roster in parallel and merge
    // students (deduped by member), tagging each with the slot they belong to
    // so Save marks every student in their OWN slot.
    const roster = useAsync(async () => {
        if (!loadedQuery || loadedQuery.slotIds.length === 0) return null;
        if (loadedQuery.slotIds.length === 1) {
            const single = await data.getClassRoster(loadedQuery.slotIds[0], loadedQuery.date);
            if (!single) return single;
            return {
                ...single,
                slotIds: loadedQuery.slotIds,
                date: single.date ?? loadedQuery.date,
                students: (single.students ?? []).map((s) => ({
                    ...s,
                    slotId: loadedQuery.slotIds[0],
                    attendanceBySlot: { [loadedQuery.slotIds[0]]: s.attendanceStatus ?? null },
                })),
            };
        }
        const results = await Promise.all(loadedQuery.slotIds.map((id) => data.getClassRoster(id, loadedQuery.date)));
        // Every slot now returns the full studio roster — keep one row per
        // student, preferring the slot they are actually enrolled in so Save
        // attributes the mark to the right batch.
        const byId = new Map();
        results.forEach((result, index) => {
            const slotId = loadedQuery.slotIds[index];
            for (const s of result.students ?? []) {
                const prev = byId.get(s.memberId);
                const attendanceBySlot = {
                    ...(prev?.attendanceBySlot ?? {}),
                    [slotId]: s.attendanceStatus ?? null,
                };
                const preferred = !prev || (s.enrolled && !prev.enrolled)
                    ? { ...s, slotId }
                    : prev;
                byId.set(s.memberId, { ...preferred, attendanceBySlot });
            }
        });
        return { students: [...byId.values()], date: loadedQuery.date, slotIds: loadedQuery.slotIds };
    }, [data, loadedQuery], { enabled: activeTab === "mark" && !!loadedQuery && loadedQuery.slotIds.length > 0 });

    // Seed the status map from the roster whenever it loads.
    useEffect(() => {
        if (!roster.data?.students) return;
        const students = roster.data.students;
        const defaults = {};
        for (const student of students) {
            const enrolledIds = Array.isArray(student.enrolledSlotIds) ? student.enrolledSlotIds : [];
            const selectedInQuery = roster.data.slotIds?.find((id) => enrolledIds.includes(id));
            const defaultSlotId = selectedInQuery ?? enrolledIds[0] ?? student.slotId ?? roster.data.slotIds?.[0];
            if (!defaultSlotId) continue;
            defaults[student.memberId] = defaultSlotId;
        }
        setSelectedSlotByMember((previous) => {
            const next = {};
            for (const student of students) {
                const options = Array.isArray(student.enrolledSlotIds) ? student.enrolledSlotIds : [];
                const previousSlot = previous[student.memberId];
                next[student.memberId] = previousSlot && options.includes(previousSlot)
                    ? previousSlot
                    : defaults[student.memberId];
            }
            return next;
        });
        const loadedStatuses = {};
        for (const student of students) {
            for (const [slotId, status] of Object.entries(student.attendanceBySlot ?? {})) {
                loadedStatuses[attendanceStatusKey(roster.data.date, student.memberId, slotId)] = status;
            }
        }
        setStatuses((previous) => ({ ...previous, ...loadedStatuses }));
        setSavedStatuses((previous) => ({ ...previous, ...loadedStatuses }));
        setEditingId(null);
    }, [roster.data]);

    // The roster endpoint returns every active studio member for the selected
    // slot, including existing marks for students who are not enrolled in it.
    const students = useMemo(() => roster.data?.students ?? [], [roster.data]);
    const trainerOptions = useMemo(() => [...new Set(students
        .map((student) => student.trainerName?.trim())
        .filter(Boolean))].sort((a, b) => a.localeCompare(b)), [students]);
    const hasUnassignedTrainer = students.some((student) => !student.trainerName?.trim());
    // Filter the full roster by student name, ID, and assigned trainer.
    const filteredStudents = useMemo(() => {
        const q = studentQuery.trim().toLowerCase();
        return students.filter((student) => {
            if (trainerFilter === "__no_trainer__" && student.trainerName?.trim()) return false;
            if (trainerFilter && trainerFilter !== "__no_trainer__" && student.trainerName?.trim() !== trainerFilter) return false;
            return !q || (student.fullName ?? "").toLowerCase().includes(q) ||
                (student.memberId ?? "").toLowerCase().includes(q);
        });
    }, [students, studentQuery, trainerFilter]);
    const studentsTotalPages = Math.max(1, Math.ceil(filteredStudents.length / MARK_PAGE_SIZE));
    const visibleStudents = filteredStudents.slice((studentsPage - 1) * MARK_PAGE_SIZE, studentsPage * MARK_PAGE_SIZE);
    useEffect(() => {
        if (studentsPage > studentsTotalPages) setStudentsPage(studentsTotalPages);
    }, [studentsPage, studentsTotalPages]);

    /* ------------------------------ walk-in students ------------------------- */
    // Students from OTHER slots who show up at a different time: search finds
    // them outside the loaded roster and the admin can mark them present/absent
    // for this session directly.
    const debouncedQuery = useDebounced(studentQuery, 300);
    const walkInSearch = useAsync(() => (debouncedQuery.trim()
        ? data.listMembers({ search: debouncedQuery.trim(), pageSize: 5 })
        : Promise.resolve({ items: [] })), [data, debouncedQuery], { enabled: activeTab === "mark" && debouncedQuery.trim().length > 0 });
    const rosterIds = useMemo(() => new Set(students.map((s) => s.memberId)), [students]);
    const walkIns = useMemo(() => (walkInSearch.data?.items ?? []).filter((m) => !rosterIds.has(m.id) && m.status === "active"), [walkInSearch.data, rosterIds]);
    const [walkInSavingId, setWalkInSavingId] = useState(null);
    const handleStudentQrDecoded = async (text) => {
        if (qrBusyRef.current) return;
        const now = Date.now();
        if (lastQrRef.current.text === text && now - lastQrRef.current.at < 2500) return;
        lastQrRef.current = { text, at: now };
        const token = parseQrPayload(text);
        if (!token) {
            toast.error("That is not a valid student QR code.");
            setQrAttempt((attempt) => attempt + 1);
            return;
        }
        qrBusyRef.current = true;
        setQrLookupLoading(true);
        try {
            const result = await data.lookupStudentClassesByQr(token);
            setQrStudent(result.member);
            setQrClasses(result.classes ?? []);
            setQrSlotIds((result.classes ?? []).map((classSlot) => classSlot.id));
        }
        catch (error) {
            toast.error(error instanceof Error ? error.message : "Unable to look up this student QR code.");
            setQrAttempt((attempt) => attempt + 1);
        }
        finally {
            qrBusyRef.current = false;
            setQrLookupLoading(false);
        }
    };
    const clearQrStudent = () => {
        setQrStudent(null);
        setQrClasses([]);
        setQrSlotIds([]);
        setQrCameraStatus({ state: "idle" });
        setQrAttempt((attempt) => attempt + 1);
    };
    const handleQrDialogOpenChange = (open) => {
        setQrDialogOpen(open);
        if (!open) clearQrStudent();
    };
    const markQrStudent = async () => {
        if (!qrStudent || qrSlotIds.length === 0) return;
        setQrSaving(true);
        try {
            const result = await data.markStudentQrAttendance({
                memberId: qrStudent.id,
                slotIds: qrSlotIds,
                date: markDate,
            });
            const marked = (result.results ?? []).filter((row) => row.status === "ok");
            const failed = (result.results ?? []).filter((row) => row.status !== "ok");
            if (marked.length > 0) {
                toast.success(`Attendance marked for ${qrStudent.fullName} · ${marked.map((row) => row.className).join(", ")}`);
            }
            if (failed.length > 0 || marked.length === 0) {
                const message = failed[0]?.message ?? result.message ?? "Could not save attendance.";
                toast.error(`${failed.length || qrSlotIds.length} ${failed.length === 1 ? "class" : "classes"} could not be marked: ${message}`);
            }
            if (loadedQuery?.slotIds?.some((slotId) => marked.some((row) => row.slotId === slotId))) roster.reload();
            summary.reload();
            if (failed.length === 0 && marked.length === qrSlotIds.length) handleQrDialogOpenChange(false);
        }
        catch (error) {
            toast.error(error instanceof Error ? error.message : "Unable to mark this student's attendance.");
        }
        finally {
            setQrSaving(false);
        }
    };
    const markWalkIn = async (memberId, status) => {
        // Walk-ins land in the first selected slot of the active group.
        const slotId = loadedQuery?.slotIds?.[0];
        if (!slotId) return;
        setWalkInSavingId(memberId);
        try {
            const result = await data.markRosterAttendance({
                slotId,
                date: markDate,
                marks: [{ memberId, status }],
            });
            const outcome = result.results?.find((row) => row.memberId === memberId);
            if (result.status === "ok" && outcome?.status === "ok") {
                toast.success(`Marked ${status}`);
                roster.reload();
                summary.reload();
            }
            else {
                toast.error(outcome?.message ?? result.message ?? "Could not mark attendance.");
            }
        }
        catch (error) {
            toast.error(error instanceof Error ? error.message : "Unable to mark attendance.");
        }
        finally {
            setWalkInSavingId(null);
        }
    };

    const changeMemberSlot = async (memberId, slotId) => {
        setSelectedSlotByMember((previous) => ({ ...previous, [memberId]: slotId }));
        const key = attendanceStatusKey(markDate, memberId, slotId);
        if (Object.prototype.hasOwnProperty.call(savedStatuses, key)) return;
        setLoadingSlotByMember((previous) => ({ ...previous, [memberId]: true }));
        try {
            const result = await data.getClassRoster(slotId, markDate);
            const student = result?.students?.find((entry) => entry.memberId === memberId);
            const status = student?.attendanceStatus ?? null;
            setStatuses((previous) => ({ ...previous, [key]: status }));
            setSavedStatuses((previous) => ({ ...previous, [key]: status }));
        }
        catch (error) {
            toast.error(error instanceof Error ? error.message : "Unable to load attendance for this class.");
        }
        finally {
            setLoadingSlotByMember((previous) => ({ ...previous, [memberId]: false }));
        }
    };

    const persist = async (marks) => {
        try {
            // Each mark carries its selected class slot so students enrolled in
            // multiple classes can be saved against the class chosen in their row.
            const bySlot = new Map();
            for (const m of marks) {
                const sid = m.slotId ?? loadedQuery?.slotIds?.[0];
                if (!sid) continue;
                if (!bySlot.has(sid)) bySlot.set(sid, []);
                bySlot.get(sid).push(m);
            }
            let total = 0;
            const savedMarks = [];
            const failedMarks = [];
            for (const [sid, slotMarks] of bySlot) {
                const result = await data.markRosterAttendance({ slotId: sid, date: loadedQuery.date, marks: slotMarks });
                if (result.status !== "ok") {
                    failedMarks.push(...slotMarks.map((mark) => ({
                        memberId: mark.memberId,
                        message: result.message ?? "Could not save attendance.",
                    })));
                    continue;
                }
                if (Array.isArray(result.results)) {
                    result.results.forEach((outcome, index) => {
                        if (outcome?.status === "ok") {
                            total += 1;
                            savedMarks.push(slotMarks[index]);
                        } else {
                            failedMarks.push({
                                memberId: outcome?.memberId ?? slotMarks[index]?.memberId,
                                message: outcome?.message ?? "Could not save attendance.",
                            });
                        }
                    });
                } else {
                    total += result.marked ?? slotMarks.length;
                    savedMarks.push(...slotMarks);
                }
            }
            if (failedMarks.length) {
                const firstFailure = failedMarks[0];
                toast.error(`${failedMarks.length} attendance ${failedMarks.length === 1 ? "mark" : "marks"} could not be saved: ${firstFailure.message}`);
            } else {
                toast.success(`Saved ${total} ${total === 1 ? "student" : "students"}`);
            }
            for (const mark of savedMarks) {
                const key = attendanceStatusKey(loadedQuery?.date, mark.memberId, mark.slotId ?? loadedQuery?.slotIds?.[0]);
                setStatuses((previous) => ({ ...previous, [key]: mark.status }));
                setSavedStatuses((previous) => ({ ...previous, [key]: mark.status }));
            }
            roster.reload(); // seed effect re-syncs statuses + savedStatuses from the server
            summary.reload();
            return failedMarks.length === 0;
        }
        catch (error) {
            toast.error(error instanceof Error ? error.message : "Unable to save attendance.");
            return false;
        }
    };

    // Rows whose local selection differs from the last saved state.
    const slotForMember = (student) => selectedSlotByMember[student.memberId] ?? student.slotId ?? loadedQuery?.slotIds?.[0];
    const statusKeyFor = (student, slotId = slotForMember(student)) => attendanceStatusKey(markDate, student.memberId, slotId);
    const pendingMarks = students.flatMap((student) => {
        const enrolledIds = (student.enrolledSlotIds ?? [])
            .filter((id) => activeSlots.some((slot) => slot.id === id));
        const slotIds = enrolledIds.length > 0 ? enrolledIds : [slotForMember(student)].filter(Boolean);
        return slotIds.flatMap((slotId) => {
            const key = statusKeyFor(student, slotId);
            return (statuses[key] ?? null) !== (savedStatuses[key] ?? null)
                ? [{ memberId: student.memberId, slotId, status: statuses[key] }]
                : [];
        });
    });
    const pendingCount = pendingMarks.length;
    const hasChanges = pendingCount > 0;

    // Clicking a status before saving = local selection only (no API call).
    const selectStatus = (memberId, slotId, status) => {
        const key = attendanceStatusKey(markDate, memberId, slotId);
        setStatuses((prev) => ({ ...prev, [key]: prev[key] === status ? null : status }));
    };

    // Bulk Save — persists every pending mark at once.
    const saveAll = async () => {
        setSavingAll(true);
        const marks = pendingMarks;
        if (marks.length > 0) await persist(marks);
        setSavingAll(false);
    };

    // Independent per-student edit (after a save) — persists that one row immediately.
    const saveStudent = async (memberId, slotId, status) => {
        setStatuses((prev) => ({ ...prev, [attendanceStatusKey(markDate, memberId, slotId)]: status }));
        setSavingId(memberId);
        const ok = await persist([{ memberId, slotId, status }]);
        setSavingId(null);
        if (ok) setEditingId(null);
    };

    // The class slots behind the current pick (1 for a single slot, many for Select All).
    const selectedSlots = useMemo(() => selectedSlotIds
        .map((id) => activeSlots.find((s) => s.id === id))
        .filter(Boolean), [selectedSlotIds, activeSlots]);

    /* ------------------------------- view section ---------------------------- */
    const [viewSlotId, setViewSlotId] = useState("all");
    const [viewClassTag, setViewClassTag] = useState("all");
    const [viewDate, setViewDate] = useState(() => ymdOf(new Date()));
    const [search, setSearch] = useState("");
    const [viewPage, setViewPage] = useState(1);
    const [editing, setEditing] = useState(null); // attendance record being corrected

    const dayRange = useMemo(() => ({ from: viewDate, to: viewDate }), [viewDate]);

    const list = useAsync(() => listAllAttendance(data, dayRange), [data, dayRange], {
        enabled: activeTab === "view",
        pollingInterval: 60_000,
        skipPollingIfUnfocused: true,
    });

    /* --------- View All: attendance by day — one date chip, no filters ------- */
    const [viewAllDate, setViewAllDate] = useState(() => ymdOf(new Date()));
    const [viewAllStatusFilter, setViewAllStatusFilter] = useState("all");
    const [viewAllPage, setViewAllPage] = useState(1);
    const viewAllRange = useMemo(() => ({ from: viewAllDate, to: viewAllDate }), [viewAllDate]);
    const viewAllMembers = useAsync(() => data.listAllMembers(), [data], { enabled: activeTab === "all" });
    const viewAllList = useAsync(() => listAllAttendance(data, viewAllRange), [data, viewAllRange], { enabled: activeTab === "all" });
    const viewAllRows = useMemo(() => {
        const attendanceByMember = new Map();
        for (const record of viewAllList.data?.items ?? []) {
            const memberId = String(record.memberId ?? "");
            if (memberId && record.attendanceStatus && !attendanceByMember.has(memberId))
                attendanceByMember.set(memberId, record);
        }
        return (viewAllMembers.data ?? [])
            .filter((member) => member.status === "active")
            .map((member) => {
                const memberId = String(member.id);
                const record = attendanceByMember.get(memberId);
                return {
                    ...record,
                    id: memberId,
                    memberId,
                    memberName: member.fullName ?? "Student",
                    memberPhoto: member.photoUrl ?? null,
                    attendanceStatus: record?.attendanceStatus ?? null,
                };
            })
            .sort((a, b) => a.memberName.localeCompare(b.memberName));
    }, [viewAllMembers.data, viewAllList.data]);
    const viewAllStats = useMemo(() => {
        const counts = Object.fromEntries(VIEW_ALL_STATUS_META.map(({ key }) => [key, 0]));
        for (const row of viewAllRows) {
            const status = VIEW_ALL_STATUS_META.some(({ key }) => key === row.attendanceStatus)
                ? row.attendanceStatus
                : "unmarked";
            counts[status] += 1;
        }
        const marked = viewAllRows.length - counts.unmarked;
        return {
            counts,
            marked,
            completion: viewAllRows.length ? Math.round((marked / viewAllRows.length) * 100) : 0,
            pieData: VIEW_ALL_STATUS_META
                .map((status) => ({ ...status, count: counts[status.key] }))
                .filter((status) => status.count > 0),
        };
    }, [viewAllRows]);
    const filteredViewAllRows = useMemo(() => {
        if (viewAllStatusFilter === "present")
            return viewAllRows.filter((row) => row.attendanceStatus === "present" || row.attendanceStatus === "late");
        if (viewAllStatusFilter === "absent")
            return viewAllRows.filter((row) => row.attendanceStatus === "absent");
        if (viewAllStatusFilter === "marked")
            return viewAllRows.filter((row) => Boolean(row.attendanceStatus));
        return viewAllRows;
    }, [viewAllRows, viewAllStatusFilter]);
    const viewAllLoading = viewAllMembers.loading || viewAllList.loading;
    const viewAllError = viewAllMembers.error ?? viewAllList.error;
    const viewAllLabel = format(new Date(`${viewAllDate}T00:00:00`), "EEE, d MMM yyyy");
    const viewAllTotalPages = Math.max(1, Math.ceil(filteredViewAllRows.length / ATTENDANCE_PAGE_SIZE));
    const visibleViewAllRows = filteredViewAllRows.slice(
        (viewAllPage - 1) * ATTENDANCE_PAGE_SIZE,
        viewAllPage * ATTENDANCE_PAGE_SIZE,
    );
    useEffect(() => {
        if (viewAllPage > viewAllTotalPages) setViewAllPage(viewAllTotalPages);
    }, [viewAllPage, viewAllTotalPages]);

    // Class-attendance rows only (those carry an attendanceStatus).
    const classRows = useMemo(() => {
        const rows = (list.data?.items ?? []).filter((r) => r.attendanceStatus);
        return rows;
    }, [list.data]);
    const slotsById = useMemo(() => new Map((slots.data ?? [])
        .map((slot) => [String(slot.id), slot])), [slots.data]);
    const classTags = useMemo(() => [...new Set([
        ...(slots.data ?? []).map((slot) => slot.classTag ?? slot.name?.split("·")[0].trim()),
        ...classRows.map((row) => attendanceClassName(row, slotsById)),
    ].filter(Boolean))].sort((a, b) => a.localeCompare(b)), [slots.data, classRows, slotsById]);

    const filteredRows = useMemo(() => {
        const q = search.trim().toLowerCase();
        return classRows.filter((r) => {
            const slotId = String(r.classSlotId ?? r.meta?.slotId ?? "");
            if (viewSlotId !== "all" && slotId !== viewSlotId) return false;
            const classTag = attendanceClassName(r, slotsById);
            if (viewClassTag !== "all" && classTag !== viewClassTag) return false;
            if (q && !(`${r.memberName ?? ""} ${r.memberId ?? ""}`.toLowerCase().includes(q))) return false;
            return true;
        });
    }, [classRows, viewSlotId, viewClassTag, slotsById, search]);
    const viewTotalPages = Math.max(1, Math.ceil(filteredRows.length / ATTENDANCE_PAGE_SIZE));
    const visibleViewRows = filteredRows.slice(
        (viewPage - 1) * ATTENDANCE_PAGE_SIZE,
        viewPage * ATTENDANCE_PAGE_SIZE,
    );
    useEffect(() => {
        if (viewPage > viewTotalPages) setViewPage(viewTotalPages);
    }, [viewPage, viewTotalPages]);

    /* Live refresh — students can scan the studio QR from the door and mark
       themselves present server-side. The Topbar broadcasts every newly
       polled notification; a burst reloads the roster, register and state
       cards so the page updates in real time (never over staff's unsaved
       local P/L/A picks, and throttled so one burst = one reload). */
    const hasUnsavedMarks = students.some((student) => {
        const key = statusKeyFor(student);
        return (statuses[key] ?? null) !== (savedStatuses[key] ?? null);
    });
    const lastLiveReloadRef = useRef(0);
    const reloadSummary = summary.reload;
    const reloadRoster = roster.reload;
    const reloadList = list.reload;
    const reloadViewAllList = viewAllList.reload;
    useEffect(() => subscribeLiveNotification(() => {
        const now = Date.now();
        if (hasUnsavedMarks || now - lastLiveReloadRef.current < 2500)
            return;
        lastLiveReloadRef.current = now;
        reloadSummary();
        if (activeTab === "mark") reloadRoster();
        if (activeTab === "view") reloadList();
        if (activeTab === "all") reloadViewAllList();
    }), [activeTab, hasUnsavedMarks, reloadSummary, reloadRoster, reloadList, reloadViewAllList]);

    /** slotId → slot lookup, so a row can show its class time ("7:00 AM – 8:15 AM").
     *  Uses the FULL slot list (not just active) so archived slots still resolve. */
    const slotById = useMemo(() => new Map((slots.data ?? []).map((s) => [String(s.id), s])), [slots.data]);
    /** "HH:mm-HH:mm" → slot, so a student's preferred slot still resolves even
     *  when they aren't formally enrolled in a batch yet. */
    const slotByTime = useMemo(
        () => new Map((slots.data ?? []).map((s) => [`${s.startTime}-${s.endTime}`, s])),
        [slots.data],
    );

    /** DISTINCT students enroled across a set of slots — a student in two
     *  morning batches counts once ("Morning (5)", not "(11)"). Sums the
     *  per-slot counts only as a fallback for cached API responses that
     *  predate `enrolledMemberIds`. */
    const slotTimeOf = (row) => {
        const start = row.slotStartTime;
        const end = row.slotEndTime;
        if (start && end) return `${fmtSlotTime(start)} – ${fmtSlotTime(end)}`;
        const slot = slotById.get(String(row.classSlotId ?? row.meta?.slotId ?? ""));
        if (!slot?.startTime || !slot?.endTime) return null;
        return `${fmtSlotTime(slot.startTime)} – ${fmtSlotTime(slot.endTime)}`;
    };

    /** Format one batch as "Morning · 8:00 AM – 9:00 AM" (or just its time). */
    const formatSlot = (slot) => {
        const group = SLOT_GROUPS.find((g) => g.key === slotGroupOf(slot.startTime));
        const time = slot.startTime && slot.endTime
            ? `${fmtSlotTime(slot.startTime)} – ${fmtSlotTime(slot.endTime)}`
            : "";
        if (!group) return time || slot.name || "Class";
        const short = group.label.replace(/\s+Slots$/, "");
        return time ? `${short} · ${time}` : short;
    };

    /** Which batch a roster student belongs to → { key, text, count, extras }.
     *  e.g. { key: "morning", text: "Morning · 8:00 AM – 9:00 AM", count: 2, extras: "…" }.
     *  Prefers their actual enrolments, falling back to their preferred slot.
     *  `count`/`extras` power the "+N" hover that lists the other batches. */
    const slotLabelOf = (s) => {
        const ids = Array.isArray(s?.enrolledSlotIds) && s.enrolledSlotIds.length > 0
            ? s.enrolledSlotIds
            : (s?.slotId ? [s.slotId] : []);
        const preferred = s?.preferredSlot ? slotByTime.get(String(s.preferredSlot)) ?? null : null;
        const primary = slotById.get(String(ids[0] ?? "")) ?? preferred;
        if (!primary) return null;
        const extras = ids.slice(1).map((id) => slotById.get(String(id))).filter(Boolean).map(formatSlot);
        const extrasText = extras.length > 0 ? `Also enrolled:\n${extras.join("\n")}` : "";
        return {
            key: slotGroupOf(primary.startTime) ?? null,
            text: formatSlot(primary),
            count: extras.length,
            extras: extrasText,
        };
    };


    const handleExport = () => {
        if (filteredRows.length === 0) {
            toast.info("Nothing to export for this day.");
            return;
        }
        const indexed = filteredRows.map((row, index) => ({ row, index }));
        downloadCsv(`attendance-${viewDate}`, toCsv(indexed, [
            { header: "Sr. no.", accessor: (r) => r.index + 1 },
            { header: "Student", accessor: (r) => r.row.memberName ?? "" },
            { header: "Payment Mode", accessor: (r) => (r.row.paymentMethod ? PAYMENT_METHOD_LABELS[r.row.paymentMethod] ?? titleCase(r.row.paymentMethod) : "") },
            { header: "Classes", accessor: (r) => (r.row.quota ? `${r.row.quota.attended}/${r.row.quota.quota}` : "") },
            { header: "Class Left", accessor: (r) => (r.row.quota ? r.row.quota.remaining : "") },
            { header: "Slot Time", accessor: (r) => slotTimeOf(r.row) ?? "" },
            { header: "Date", accessor: (r) => r.row.sessionDate ?? "" },
            { header: "Status", accessor: (r) => STATUS_META[r.row.attendanceStatus]?.label ?? "" },
            { header: "Marked By", accessor: (r) => r.row.scannerName ?? "" },
        ]));
        toast.success(`Exported ${filteredRows.length} records`);
    };

    const summaryData = summary.data;

    return (<div className="space-y-8">
      {/* ------------------------------- Header ------------------------------- */}
      <div className="flex flex-col gap-6 xl:flex-row xl:items-start xl:justify-between">
        <div className="space-y-1 sm:space-y-2">
          <div className="flex items-center gap-1.5 text-km-gold sm:gap-2">
            <span className="flex size-5 shrink-0 items-center justify-center rounded-full border border-km-gold/30 bg-km-gold/10 sm:size-6">
              <ChevronLeftIcon className="size-3 sm:size-3.5"/>
            </span>
            <span className="text-xs font-medium sm:text-sm">Attendance</span>
          </div>
          <h1 className="font-sans text-lg font-bold tracking-tight sm:text-3xl sm:font-semibold">Manage Attendance</h1>
          <p className="max-w-xl text-xs text-muted-foreground sm:text-sm">
            Mark attendance for students and view past records — all in one place.
          </p>
        </div>
       
      </div>

      {/* ------------- Tabs: View All | Mark | View | Attendance history ------------- */}
      <Tabs defaultValue="all" value={activeTab} onValueChange={setTab} className="space-y-6">
      <TabsList className="h-auto w-full rounded-full justify-start gap-1 bg-muted p-1.5" style={{ height: "auto" }}>
          <TabsTrigger value="all" className="h-11 flex-1 rounded-full px-2 py-0 text-[11px] font-medium [&>svg]:text-foreground/80 data-[state=active]:font-semibold data-[state=active]:[&>svg]:text-primary sm:h-auto sm:flex-none sm:px-4 sm:py-1 sm:text-sm">
            <ListIcon className="size-4"/>
            <span>View All</span>
          </TabsTrigger>
          <span aria-hidden="true" className="h-5 w-px shrink-0 self-center bg-foreground/15"/>
          <TabsTrigger value="mark" className="h-11 flex-1 rounded-full px-2 py-0 text-[11px] font-medium [&>svg]:text-foreground/80 data-[state=active]:font-semibold data-[state=active]:[&>svg]:text-primary sm:h-auto sm:flex-none sm:px-4 sm:py-1 sm:text-sm">
            <ClipboardCheckIcon className="size-4"/>
            <span className="sm:hidden">Mark</span>
            <span className="hidden sm:inline">Mark Attendance</span>
          </TabsTrigger>
          <span aria-hidden="true" className="h-5 w-px shrink-0 self-center bg-foreground/15"/>
          <TabsTrigger value="view" className="h-11 flex-1 rounded-full px-2 py-0 text-[11px] font-medium [&>svg]:text-foreground/80 data-[state=active]:font-semibold data-[state=active]:[&>svg]:text-primary sm:h-auto sm:flex-none sm:px-4 sm:py-1 sm:text-sm">
            <EyeIcon className="size-4"/>
            <span className="sm:hidden">View</span>
            <span className="hidden sm:inline">Slot Attendance</span>
          </TabsTrigger>
          <span aria-hidden="true" className="h-5 w-px shrink-0 self-center bg-foreground/15"/>
          <TabsTrigger value="history" className="h-11 flex-1 rounded-full px-2 py-0 text-[11px] font-medium [&>svg]:text-foreground/80 data-[state=active]:font-semibold data-[state=active]:[&>svg]:text-primary sm:h-auto sm:flex-none sm:px-4 sm:py-1 sm:text-sm">
            <HistoryIcon className="size-4"/>
            <span className="sm:hidden">History</span>
            <span className="hidden sm:inline">Attendance History</span>
          </TabsTrigger>
        </TabsList>
        {activeTab !== "all" ? (
          <div className="grid w-full grid-cols-4 gap-1.5 sm:gap-3 xl:w-auto">
            <StatCard label="Total Students" value={summaryData?.totalStudents ?? 0} icon={<UsersIcon className="size-4"/>} tone="neutral"/>
            <StatCard label="Present Today" value={summaryData?.presentToday ?? 0} icon={<CheckCircle2Icon className="size-4"/>} tone="present"/>
            <StatCard label="Absent Today" value={summaryData?.absentToday ?? 0} icon={<XCircleIcon className="size-4"/>} tone="absent"/>
            <StatCard label="Attendance Rate" value={`${summaryData?.attendanceRate ?? 0}%`} icon={<GaugeIcon className="size-4"/>} tone="rate"/>
          </div>
        ) : null}
        <TabsContent value="mark">
        <div className="mb-3 flex justify-end">
          <Button type="button" variant="outline" className="gap-2" onClick={() => handleQrDialogOpenChange(true)}>
            <QrCodeIcon className="size-4"/>
            Mark by student QR
          </Button>
        </div>
     
        {/* Mobile: roster filters sit right under the tab bar, outside the
            card — the roster below is its own card (mobile-first spec). */}
        <div className="mb-3 sm:hidden">
          <SlotFilters
            variant="chip"
            slotsLoading={slots.loading}
            activeSlots={activeSlots}
            slotGroup={slotGroup}
            slotPick={slotPick}
            markDate={markDate}
            studentQuery={studentQuery}
            trainerFilter={trainerFilter}
            trainerOptions={trainerOptions}
            hasUnassignedTrainer={hasUnassignedTrainer}
            groupedSlots={groupedSlots}
            currentGroupSlots={currentGroupSlots}
            onSlotGroup={handleSlotGroup}
            onSlotPick={handleSlotPick}
            onDate={setMarkDate}
            onSearch={setStudentQuery}
            onTrainerChange={setTrainerFilter}
          />
        </div>

        
      <Card className="rounded-none border-0 bg-transparent py-0 shadow-none sm:rounded-xl sm:border sm:border-border/70 sm:bg-card sm:py-6 sm:shadow-sm">
        <CardContent className="space-y-2.5 p-2 sm:space-y-5 sm:p-5">

          {slotPick ? (() => {
            const instructorNames = [...new Set(selectedSlots
              .map((s) => s.instructorName)
              .filter(Boolean))];
            const slotCountText = slotPick === "__all__"
              ? `${selectedSlots.length} slots`
              : `${selectedSlots.length} slot`;
            const detailText = slotPick === "__all__"
              ? `${selectedSlots.length} slots selected — each student is saved to their own slot`
              : `${selectedSlots.length} slot selected`;
            return (<>
              {/* Mobile: small compact chips (the long explanation rides as a tooltip) */}
              <div className="flex flex-wrap items-center gap-1.5 sm:hidden">
                <span className="inline-flex items-center rounded-full border border-border/70 bg-secondary px-2 py-0.5 text-[10px] font-medium text-foreground" title={detailText}>
                  {slotCountText}
                </span>
                {instructorNames.length > 0 ? (<Badge variant="outline" className="max-w-32 gap-1 border-primary/30 bg-primary/10 px-2 py-0.5 text-[10px] font-medium text-primary">
                    <UsersIcon className="size-2.5 shrink-0"/> <span className="truncate">{instructorNames.join(", ")}</span>
                  </Badge>) : null}
              </div>
              {/* sm+: descriptive info row */}
              <div className="hidden flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground sm:flex">
                <span className="font-semibold text-foreground">{slotGroup === "all" ? "All Slots:" : `${activeGroup?.label}:`}</span>
                {detailText}
                {instructorNames.length > 0 ? (<Badge variant="outline" className="gap-1 border-primary/30 bg-primary/10 px-2 py-0 font-medium text-primary">
                    <UsersIcon className="size-3"/> {instructorNames.join(", ")}
                  </Badge>) : null}
              </div>
            </>);
          })() : null}

          {/* Students panel — mobile: the "Students (n)" row hides (chips +
              info line carry the context); sm+ shows the boxed roster with
              its heading and inline filters. */}
          <div className="rounded-none border-0 sm:rounded-xl sm:border sm:border-border/70">
            <div className="hidden flex-wrap items-center justify-between gap-3 sm:flex sm:border-b sm:border-border/70 sm:px-4 sm:py-2.5">
              <div className="flex items-center gap-2 text-sm font-medium">
                <UsersIcon className="size-4 text-muted-foreground"/>
                Students{" "}
                <span className="text-muted-foreground">
                  ({filteredStudents.length === students.length
                    ? students.length
                    : `${filteredStudents.length}/${students.length}`})
                </span>
              </div>
              {/* Compact filters: Slot | Slot Timings | Date | Search student.
                  Mobile: a labelled 2×2 grid (mockup layout); sm+ keeps the
                  inline row. The <label> wrappers collapse via sm:contents so
                  the sm+ flow is byte-identical to before. */}
              <SlotFilters
                variant="inline"
                slotsLoading={slots.loading}
                activeSlots={activeSlots}
                slotGroup={slotGroup}
                slotPick={slotPick}
                markDate={markDate}
                studentQuery={studentQuery}
                trainerFilter={trainerFilter}
                trainerOptions={trainerOptions}
                hasUnassignedTrainer={hasUnassignedTrainer}
                groupedSlots={groupedSlots}
                currentGroupSlots={currentGroupSlots}
                onSlotGroup={handleSlotGroup}
                onSlotPick={handleSlotPick}
                onDate={setMarkDate}
                onSearch={setStudentQuery}
                onTrainerChange={setTrainerFilter}
              />
            </div>

            {!loadedQuery ? (<div className="flex flex-col items-center gap-2 px-2 py-5 text-center sm:px-4 sm:py-12">
                <span className="flex size-12 items-center justify-center rounded-full border border-km-gold/30 bg-km-gold/10 text-km-gold">
                  <UsersIcon className="size-5"/>
                </span>
                <p className="text-sm font-medium">Pick a slot timing to load students</p>
                <p className="text-xs text-muted-foreground">Students will appear here to mark their attendance.</p>
              </div>) : roster.loading ? (<div className="px-2 py-5 text-center text-sm text-muted-foreground sm:px-4 sm:py-8">Loading students…</div>) : students.length === 0 ? (<div className="px-2 py-5 text-center text-sm text-muted-foreground sm:px-4 sm:py-8">
                No student in this slot.
              </div>) : filteredStudents.length === 0 ? (<div className="px-2 py-5 text-center text-sm text-muted-foreground sm:px-4 sm:py-8">
                    No students match the selected filters.
              </div>) : (<ul className="space-y-2 p-0 sm:space-y-0 sm:divide-y sm:divide-border/60 sm:p-0">
                {visibleStudents.map((s) => {
              const slotId = slotForMember(s);
              const statusKey = statusKeyFor(s);
              const saved = savedStatuses[statusKey] ?? null;
              const activeEnrollmentSlots = (s.enrolledSlotIds ?? [])
                .map((id) => activeSlots.find((slot) => slot.id === id))
                .filter(Boolean);
              const isLoadingSlot = Boolean(loadingSlotByMember[s.memberId]);
              const isEditing = editingId === s.memberId;
              const isSaved = Boolean(saved) && !isEditing && statuses[statusKey] === saved;
              const enrolled = slotLabelOf(s);
              return (<li key={s.memberId} className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border/60 px-3 py-2.5 shadow-[0_1px_2px_rgb(0_0_0/0.04)] sm:rounded-none sm:border-0 sm:px-4 sm:py-3 sm:shadow-none">
                    <div className="flex min-w-0 items-center gap-3">
                      <SmartImage src={s.photoUrl} name={s.fullName ?? "Student"} className="size-8 shrink-0"/>
                      <div className="min-w-0">
                        <p className="truncate text-sm font-medium">{s.fullName}</p>
                        <p className="text-xs text-muted-foreground">
                          {/* Quota chips beneath the name — mirrors the students-page
                              tone rule (4+ left green · 2–3 yellow · 0–1 red). */}
                          {s.quota && s.quota.status !== "none" ? (() => {
                            const tone = s.quota.status === "exceeded" || s.quota.status === "expired" || s.quota.remaining < 2
                              ? "border-destructive/30 bg-destructive/10 text-destructive"
                              : s.quota.remaining < 4
                                ? "border-warning/30 bg-warning/10 text-warning"
                                : "border-success/30 bg-success/10 text-success";
                            const left = s.quota.status === "exceeded"
                              ? `${s.quota.exceeded} over`
                              : s.quota.status === "expired"
                                ? "0 left"
                                : `${s.quota.remaining} left`;
                            return (<span className="inline-flex flex-wrap items-center gap-1 align-middle sm:mx-0.5">
                              <span className="rounded border border-border/60 bg-muted px-1 py-px text-[9px] font-medium leading-tight tabular text-muted-foreground sm:text-[10px]">
                                Classes {s.quota.quota ?? "—"}
                              </span>
                              <span className={cn("rounded border px-1 py-px text-[9px] font-medium leading-tight tabular sm:text-[10px]", tone)}>
                                {left}
                              </span>
                            </span>);
                          })() : null}
                          {enrolled ? (<span className="inline-flex items-center gap-1.5 align-middle whitespace-nowrap sm:ml-1.5">
                              <span aria-hidden="true" className={cn("size-1.5 shrink-0 rounded-full", GROUP_DOT[enrolled.key] ?? "bg-muted-foreground/40")}/>
                              <span>{enrolled.text}</span>
                              {enrolled.count > 0 ? (<span className="cursor-help text-muted-foreground/70" title={enrolled.extras}>+{enrolled.count}</span>) : null}
                            </span>) : null}
                          {s.trainerName ? (<span className="inline-flex items-center gap-1 align-middle whitespace-nowrap text-[11px] sm:ml-1.5" title={`Assigned teacher: ${s.trainerName}`}>
                              <UsersIcon className="size-3 shrink-0"/>
                              {s.trainerName}
                            </span>) : null}
                        </p>
                      </div>
                      {savingId === s.memberId ? <Loader2Icon className="size-3.5 animate-spin text-muted-foreground"/> : null}
                    </div>
                    <div className="flex flex-wrap items-center justify-end gap-1.5">
                    {activeEnrollmentSlots.length > 1 ? (<select
                        aria-label={`Class for ${s.fullName}`}
                        className="h-8 max-w-40 rounded-md border border-input bg-background px-2 text-xs"
                        value={slotId}
                        disabled={isLoadingSlot || savingId === s.memberId}
                        onChange={(event) => void changeMemberSlot(s.memberId, event.target.value)}
                      >
                        {activeEnrollmentSlots.map((slot) => (<option key={slot.id} value={slot.id}>
                            {slot.name} · {formatSlot(slot)}
                          </option>))}
                      </select>) : null}
                    {isLoadingSlot ? <Loader2Icon className="size-3.5 animate-spin text-muted-foreground"/> : null}
                    {isSaved ? (<div className="flex items-center gap-1.5">
                        <button type="button" className="cursor-pointer transition-opacity hover:opacity-80" aria-label={`Remove attendance for ${s.fullName}`} title="Remove attendance" disabled={savingId === s.memberId} onClick={() => saveStudent(s.memberId, slotId, null)}>
                          <StatusTick status={saved}/>
                        </button>
                        <Button size="sm" variant="outline" className="h-7 w-7 rounded-full p-0 text-xs text-muted-foreground hover:text-emerald-600" aria-label={`Edit attendance for ${s.fullName}`} onClick={() => {
                setEditingId(s.memberId);
                setStatuses((prev) => ({ ...prev, [statusKey]: saved }));
            }}>
                          <PencilIcon className="size-3"/>
                        </Button>
                      </div>) : (<div className="flex items-center gap-1.5">
                        {STATUS_ORDER.map((st) => {
                const meta = STATUS_META[st];
                const active = statuses[statusKey] === st;
                return (<Button key={st} size="sm" variant={active ? "secondary" : "outline"} aria-label={meta.label} title={meta.label} aria-pressed={active} disabled={isLoadingSlot || savingId === s.memberId} className={cn("h-8 gap-1 rounded-full px-2 text-xs whitespace-nowrap transition-colors sm:h-9 sm:gap-1.5 sm:px-2.5 sm:font-bold sm:text-[13px]", active ? meta.activeText : cn("text-muted-foreground", meta.hover))} onClick={() => isEditing ? saveStudent(s.memberId, slotId, st) : selectStatus(s.memberId, slotId, st)}>
                              <span className={cn("inline-flex size-3.5 shrink-0 items-center justify-center rounded-full border-2 text-white transition-colors sm:size-4", active ? meta.activeRing : "border-border/60")}>
                                {active ? (<CheckIcon className="size-2 sm:size-2.5" strokeWidth={3}/>) : null}
                              </span>
                              {meta.short}
                            </Button>);
            })}
                        {isEditing ? (<Button size="sm" variant="ghost" className="h-7 w-7 rounded-full p-0 text-muted-foreground hover:text-emerald-600" aria-label="Cancel edit" onClick={() => setEditingId(null)}>
                            <XIcon className="size-3.5"/>
                          </Button>) : null}
                      </div>)}
                    </div>
                  </li>);
            })}
              </ul>)}

          {/* Walk-in students (search-only, outside the slot roster) — shown when
              the search matches students not enrolled in this slot. */}
          {studentQuery.trim() && walkIns.length > 0 ? (<div className="border-t border-border/70 px-4 py-3">
              <p className="text-xs font-medium text-muted-foreground">Walk-in · not in this slot</p>
              <ul className="mt-2 space-y-2">
                {walkIns.map((m) => (<li key={m.id} className="flex items-center justify-between gap-3 rounded-lg border border-border/60 px-3 py-2">
                    <div className="flex min-w-0 items-center gap-3">
                      <SmartImage src={m.photoUrl} name={m.fullName ?? "Student"} className="size-8 shrink-0"/>
                      <div className="min-w-0">
                        <p className="truncate text-sm font-medium">{m.fullName}</p>
                        <p className="truncate text-xs text-muted-foreground">{m.planName ?? "Walk-in"}</p>
                      </div>
                    </div>
                    {walkInSavingId === m.id ? <Loader2Icon className="size-4 animate-spin text-muted-foreground"/> : (<div className="flex items-center gap-1.5">
                        <Button size="sm" variant="outline" aria-label={`Mark ${m.fullName} present`} className="h-8 gap-1 rounded-full px-2 text-xs text-success hover:border-success hover:bg-success/10 transition-colors sm:h-9 sm:gap-1.5 sm:px-2.5 sm:font-bold sm:text-[13px]" onClick={() => markWalkIn(m.id, "present")}>
                          <span className="inline-flex size-3.5 shrink-0 items-center justify-center rounded-full border-2 border-success/40 transition-colors group-hover:border-success sm:size-4"/>
                          P
                        </Button>
                        <Button size="sm" variant="outline" aria-label={`Mark ${m.fullName} absent`} className="h-8 gap-1 rounded-full px-2 text-xs text-destructive hover:border-destructive hover:bg-destructive/10 transition-colors sm:h-9 sm:gap-1.5 sm:px-2.5 sm:font-bold sm:text-[13px]" onClick={() => markWalkIn(m.id, "absent")}>
                          <span className="inline-flex size-3.5 shrink-0 items-center justify-center rounded-full border-2 border-destructive/40 transition-colors sm:size-4"/>
                          A
                        </Button>
                      </div>)}
                  </li>))}
              </ul>
            </div>) : null}

          {filteredStudents.length > MARK_PAGE_SIZE ? (<div className="flex flex-col gap-2 border-t border-border/70 px-2 py-3 sm:flex-row sm:items-center sm:justify-between sm:px-4">
              <p className="text-xs text-muted-foreground">
                Showing {(studentsPage - 1) * MARK_PAGE_SIZE + 1}–{Math.min(studentsPage * MARK_PAGE_SIZE, filteredStudents.length)} of {filteredStudents.length} students
              </p>
              <div className="flex items-center justify-between gap-2 sm:justify-end">
                <Button size="sm" variant="outline" aria-label="Previous students" disabled={studentsPage <= 1} onClick={() => setStudentsPage((page) => Math.max(1, page - 1))}>
                  <ChevronLeftIcon/> Previous
                </Button>
                <span className="text-xs text-muted-foreground tabular-nums">
                  Page {studentsPage} of {studentsTotalPages}
                </span>
                <Button size="sm" variant="outline" aria-label="Next students" disabled={studentsPage >= studentsTotalPages} onClick={() => setStudentsPage((page) => Math.min(studentsTotalPages, page + 1))}>
                  Next <ChevronRightIcon/>
                </Button>
              </div>
            </div>) : null}

          {/* Bulk commit at the bottom of the sheet.
              Mobile: only the two buttons (no box/status line); sm+ keeps the
              full-width footer with the status text. */}
          <div className="flex flex-wrap items-center justify-end gap-2 sm:w-full sm:flex-nowrap sm:items-center sm:justify-between sm:border-t sm:border-border/70 sm:px-4 sm:py-3">
              <p className="hidden text-xs text-muted-foreground sm:block">
                {students.length === 0
                  ? "No students loaded — select a slot."
                  : hasChanges
                    ? `${pendingCount} ${pendingCount === 1 ? "change" : "changes"} unsaved`
                    : "All changes saved"}
              </p>
              <div className="flex w-full flex-wrap items-center gap-2 sm:ml-auto sm:w-auto">
                <Button size="sm" className="h-8 flex-1 gap-1.5 px-4 sm:flex-none" disabled={students.length === 0 || !hasChanges || savingAll} onClick={saveAll}>
                  {savingAll ? <Loader2Icon className="size-3.5 animate-spin"/> : <SaveIcon className="size-3.5"/>}
                  Save{pendingCount > 0 ? ` (${pendingCount})` : ""}
                </Button>
              </div>
            </div>
          </div>
        </CardContent>
      </Card>
      </TabsContent>

      {/* ------------------------------ View section ---------------------------- */}
      <TabsContent value="view">
      <Card className="graphite-surface border-border/70">
        <CardContent className="space-y-5 p-5">

          {/* Register table */}
          <div className="rounded-xl border border-border/70">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border/70 px-4 py-2.5">
              <div className="flex items-center gap-2 text-sm font-medium">
                <ClipboardCheckIcon className="size-4 text-muted-foreground"/>
                Register{" "}
                <span className="text-muted-foreground">
                  ({filteredRows.length === classRows.length
                    ? classRows.length
                    : `${filteredRows.length}/${classRows.length}`})
                </span>
              </div>
              {/* Compact filters: Slot | Class | Date | Search student | Export */}
              <div className="flex w-full flex-wrap items-center gap-1.5 sm:w-auto">
                <select
                  aria-label="Class Slot"
                  className="h-8 w-full rounded-md border border-input bg-transparent px-2 text-xs outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 dark:bg-input/30 sm:w-auto sm:max-w-56"
                  value={viewSlotId}
                  onChange={(e) => {
                    setViewSlotId(e.target.value);
                    setViewPage(1);
                  }}
                >
                  <option value="all">Slot: All Classes</option>
                  {SLOT_GROUPS.map((group) => {
                    const groupSlots = groupedSlots[group.key] ?? [];
                    if (groupSlots.length === 0) return null;
                    return (<optgroup key={group.key} label={group.label}>
                      {groupSlots.map((s) => {
                        const timeText = `${fmtSlotTime(s.startTime)} - ${fmtSlotTime(s.endTime)}`;
                        // Slot names are usually auto-generated from the same
                        // times — as "8:00 AM – 9:00 AM" (12h) or "12:00 – 13:00"
                        // (24h, from the gym-import batches). Skip the name
                        // whenever it is just a time range, in any format.
                        const isTimeName = /^\d{1,2}:\d{2}\s*(AM|PM)?\s*[–-]\s*\d{1,2}:\d{2}\s*(AM|PM)?$/i
                          .test((s.name ?? "").trim());
                        const label = s.name && !isTimeName ? `${s.name} · ${timeText}` : timeText;
                        return (<option key={s.id} value={s.id}>{label}</option>);
                      })}
                    </optgroup>);
                  })}
                </select>
                <select
                  aria-label="Class"
                  className="h-8 w-full rounded-md border border-input bg-transparent px-2 text-xs outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 dark:bg-input/30 sm:w-auto"
                  value={viewClassTag}
                  onChange={(e) => {
                    setViewClassTag(e.target.value);
                    setViewPage(1);
                  }}
                >
                  <option value="all">Class: All</option>
                  {classTags.map((tag) => <option key={tag} value={tag}>{tag}</option>)}
                </select>
                <Input aria-label="Date" type="date" value={viewDate} onChange={(e) => {
                    setViewDate(e.target.value);
                    setViewPage(1);
                }} className="h-8 w-full text-xs sm:w-36"/>
                <div className="relative w-full sm:w-40">
                  <SearchIcon className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground"/>
                  <Input aria-label="Search student" placeholder="Search student" className="h-8 w-full pl-7 text-xs" value={search} onChange={(e) => {
                      setSearch(e.target.value);
                      setViewPage(1);
                  }}/>
                </div>
                <Button size="sm" variant="outline" className="ml-auto h-8 gap-1 px-2.5 text-xs" onClick={handleExport} disabled={list.loading}>
                  {list.loading ? <Loader2Icon className="size-3.5 animate-spin"/> : <DownloadIcon className="size-3.5"/>}
                  Export
                </Button>
              </div>
            </div>

            {list.loading ? (<div className="px-4 py-10 text-center text-sm text-muted-foreground">Loading attendance…</div>) : filteredRows.length === 0 ? (<div className="px-4 py-10 text-center text-sm text-muted-foreground">
                No attendance recorded for {formatDateTime(new Date(`${viewDate}T00:00:00`)).split(",")[0]}.
              </div>) : (<div className="overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead className="w-12">Sr. no.</TableHead>
                      <TableHead>Student Name</TableHead>
                      <TableHead>Classes name</TableHead>
                      <TableHead>Payment Mode</TableHead>
                      <TableHead>Classes</TableHead>
                      <TableHead>Class Left</TableHead>
                      <TableHead>Slot Time</TableHead>
                      <TableHead>Status</TableHead>
                      <TableHead className="text-right">Actions</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {visibleViewRows.map((row, index) => (<TableRow key={row.id}>
                        <TableCell className="text-sm text-muted-foreground tabular-nums">{(viewPage - 1) * ATTENDANCE_PAGE_SIZE + index + 1}</TableCell>
                        <TableCell>
                          <div className="flex items-center gap-3">
                            <SmartImage src={row.memberPhoto} name={row.memberName ?? "Student"} className="size-8 shrink-0"/>
                            <div className="min-w-0">
                              <p className="truncate text-sm font-medium">{row.memberName ?? "Student"}</p>
                            </div>
                          </div>
                        </TableCell>
                        <TableCell className="text-sm text-muted-foreground">
                          {attendanceClassName(row, slotsById) ?? "—"}
                        </TableCell>
                        <TableCell><PaymentChip method={row.paymentMethod}/></TableCell>
                        <TableCell className="text-sm tabular-nums text-muted-foreground">
                          {row.quota ? `${row.quota.attended}/${row.quota.quota}` : "—"}
                        </TableCell>
                        <TableCell><ClassLeftChip quota={row.quota}/></TableCell>
                        <TableCell className="text-sm tabular-nums text-muted-foreground">
                          {slotTimeOf(row) ?? "—"}
                        </TableCell>
                        <TableCell><StatusChip status={row.attendanceStatus}/></TableCell>
                        <TableCell className="text-right">
                          <div className="flex items-center justify-end gap-1.5">
                            <Button size="icon-xs" variant="ghost" aria-label={`Open ${row.memberName ?? "student"}'s profile`} asChild>
                              <Link to={`/members/${row.memberId}`}>
                                <EyeIcon/>
                              </Link>
                            </Button>
                            {canCorrect ? (<Button size="icon-xs" variant="ghost" aria-label={`Correct attendance for ${row.memberName ?? "student"}`} onClick={() => setEditing(row)}>
                                <PencilIcon/>
                              </Button>) : null}
                          </div>
                        </TableCell>
                      </TableRow>))}
                  </TableBody>
                </Table>
              </div>)}
            {!list.loading && filteredRows.length > 0 ? (<div className="flex flex-col gap-3 border-t border-border/70 px-3 py-3 sm:flex-row sm:items-center sm:justify-between sm:px-4">
                <p className="text-xs text-muted-foreground">
                  Showing {(viewPage - 1) * ATTENDANCE_PAGE_SIZE + 1}–{Math.min(viewPage * ATTENDANCE_PAGE_SIZE, filteredRows.length)} of {filteredRows.length} records
                </p>
                <div className="flex items-center justify-between gap-2 sm:justify-end">
                  <Button size="sm" variant="outline" aria-label="Previous attendance page" disabled={viewPage <= 1} onClick={() => setViewPage((page) => Math.max(1, page - 1))}>
                    <ChevronLeftIcon/> Previous
                  </Button>
                  <span className="text-xs text-muted-foreground tabular-nums">Page {viewPage} of {viewTotalPages}</span>
                  <Button size="sm" variant="outline" aria-label="Next attendance page" disabled={viewPage >= viewTotalPages} onClick={() => setViewPage((page) => Math.min(viewTotalPages, page + 1))}>
                    Next <ChevronRightIcon/>
                  </Button>
                </div>
              </div>) : null}
          </div>
        </CardContent>
      </Card>
      </TabsContent>

      {/* ------------------------- Attendance history ------------------------- */}
      <TabsContent value="history">
        <AttendanceHistoryContent/>
      </TabsContent>

      {/* ------- View All: aaj ki attendance — no filters, one date chip ------- */}
      <TabsContent value="all">
        <div className="space-y-5">
          <Card className="graphite-surface gap-0 overflow-hidden border-border/70">
            <CardContent className="flex flex-col gap-4 p-4 sm:flex-row sm:items-center sm:justify-between sm:p-5">
              <div className="space-y-1">
                <p className="text-xs font-semibold uppercase tracking-[0.16em] text-primary">Daily attendance</p>
                <h2 className="text-lg font-semibold tracking-tight sm:text-xl">{viewAllLabel}</h2>
                <p className="text-sm text-muted-foreground">Every active student is included, whether marked or not.</p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <Badge variant="secondary" className="gap-1.5 rounded-full px-3 py-1">
                  <UsersIcon className="size-3.5" />
                  {viewAllLoading ? "Loading…" : `${viewAllRows.length} active students`}
                </Badge>
                <label className="relative inline-flex w-fit cursor-pointer items-center gap-2 rounded-full border border-border/70 bg-background/70 px-3 py-2 text-sm font-medium transition-colors hover:border-primary/40 hover:bg-secondary" title="Change date">
                  <CalendarIcon className="size-4 text-primary"/>
                  <span>{viewAllLabel}</span>
                  <input
                    type="date"
                    aria-label="Attendance date"
                    value={viewAllDate}
                    onChange={(e) => {
                      if (e.target.value) {
                        setViewAllDate(e.target.value);
                        setViewAllPage(1);
                      }
                    }}
                    onClick={(e) => { try { e.currentTarget.showPicker(); } catch { /* older browsers: focus the date field */ } }}
                    className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
                  />
                </label>
              </div>
            </CardContent>
          </Card>

          {viewAllError ? (<ErrorState message={viewAllError} onRetry={() => {
                viewAllMembers.reload();
                viewAllList.reload();
            }}/>)
            : viewAllLoading ? (
              <>
                <div className="grid gap-3 grid-cols-2 xl:grid-cols-4">
                  {Array.from({ length: 4 }, (_, index) => <Skeleton key={index} className="h-24 rounded-xl" />)}
                </div>
                <div className="grid gap-4 lg:grid-cols-3">
                  <Skeleton className="h-80 rounded-xl lg:col-span-2" />
                  <Skeleton className="h-80 rounded-xl" />
                </div>
              </>
            ) : viewAllRows.length === 0 ? (
              <EmptyState title="No active students found" description="Active student attendance will appear here." />
            ) : (
              <>
                <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
                  <AttendanceFilterCard
                    label="Active Students"
                    value={viewAllRows.length}
                    hint="Show everyone"
                    icon={<UsersIcon className="size-5"/>}
                    tone="neutral"
                    active={viewAllStatusFilter === "all"}
                    onClick={() => {
                      setViewAllStatusFilter("all");
                      setViewAllPage(1);
                    }}
                  />
                  <AttendanceFilterCard
                    label="Present"
                    value={viewAllStats.counts.present + viewAllStats.counts.late}
                    hint="Present and late"
                    icon={<CheckCircle2Icon className="size-5"/>}
                    tone="present"
                    active={viewAllStatusFilter === "present"}
                    onClick={() => {
                      setViewAllStatusFilter("present");
                      setViewAllPage(1);
                    }}
                  />
                  <AttendanceFilterCard
                    label="Absent"
                    value={viewAllStats.counts.absent}
                    hint="Students marked absent"
                    icon={<XCircleIcon className="size-5"/>}
                    tone="absent"
                    active={viewAllStatusFilter === "absent"}
                    onClick={() => {
                      setViewAllStatusFilter("absent");
                      setViewAllPage(1);
                    }}
                  />
                  <AttendanceFilterCard
                    label="Marked"
                    value={`${viewAllStats.completion}%`}
                    hint="Show all marked students"
                    icon={<GaugeIcon className="size-5"/>}
                    tone="rate"
                    active={viewAllStatusFilter === "marked"}
                    onClick={() => {
                      setViewAllStatusFilter("marked");
                      setViewAllPage(1);
                    }}
                  />
                </div>

                <div className="grid gap-4 lg:grid-cols-3">
                  <Card className="graphite-surface gap-0 border-border/70 lg:col-span-2">
                    <CardHeader className="flex flex-row items-start justify-between gap-3 space-y-0 pb-2">
                      <div className="space-y-1">
                        <CardTitle className="text-base">Attendance by status</CardTitle>
                        <p className="text-xs text-muted-foreground">Student count for {viewAllLabel}</p>
                      </div>
                      <span className="rounded-lg bg-primary/10 p-2 text-primary"><ActivityIcon className="size-4" /></span>
                    </CardHeader>
                    <CardContent className="h-64 pb-4 sm:h-72">
                      <ResponsiveContainer width="100%" height="100%">
                        <BarChart data={VIEW_ALL_STATUS_META.map((status) => ({ ...status, count: viewAllStats.counts[status.key] }))} margin={{ top: 8, right: 8, left: -18, bottom: 0 }}>
                          <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" vertical={false} />
                          <XAxis dataKey="label" tick={{ fontSize: 10, fill: "var(--muted-foreground)" }} axisLine={false} tickLine={false} interval={0} />
                          <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: "var(--muted-foreground)" }} axisLine={false} tickLine={false} width={36} />
                          <Tooltip contentStyle={{ background: "var(--card)", border: "1px solid var(--border)", borderRadius: "0.75rem", color: "var(--foreground)" }} />
                          <Bar dataKey="count" name="Students" radius={[5, 5, 0, 0]} maxBarSize={38}>
                            {VIEW_ALL_STATUS_META.map((status) => <Cell key={status.key} fill={status.color} />)}
                          </Bar>
                        </BarChart>
                      </ResponsiveContainer>
                    </CardContent>
                  </Card>

                  <Card className="graphite-surface gap-0 border-border/70">
                    <CardHeader className="flex flex-row items-start justify-between gap-3 space-y-0 pb-2">
                      <div className="space-y-1">
                        <CardTitle className="text-base">Attendance split</CardTitle>
                        <p className="text-xs text-muted-foreground">Marked status vs not marked</p>
                      </div>
                      <span className="rounded-lg bg-primary/10 p-2 text-primary"><PieChartIcon className="size-4" /></span>
                    </CardHeader>
                    <CardContent>
                      <div className="relative mx-auto h-52 max-w-64">
                        <ResponsiveContainer width="100%" height="100%">
                          <PieChart>
                            <Pie data={viewAllStats.pieData} dataKey="count" nameKey="label" innerRadius={56} outerRadius={82} paddingAngle={3} stroke="none">
                              {viewAllStats.pieData.map((status) => <Cell key={status.key} fill={status.color} />)}
                            </Pie>
                            <Tooltip contentStyle={{ background: "var(--card)", border: "1px solid var(--border)", borderRadius: "0.75rem", color: "var(--foreground)" }} />
                          </PieChart>
                        </ResponsiveContainer>
                        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
                          <p className="text-2xl font-semibold tabular-nums">{viewAllRows.length}</p>
                          <p className="text-[10px] font-medium uppercase tracking-[0.14em] text-muted-foreground">Students</p>
                        </div>
                      </div>
                      <ul className="mt-2 grid grid-cols-2 gap-x-3 gap-y-2">
                        {viewAllStats.pieData.map((status) => (
                          <li key={status.key} className="flex min-w-0 items-center justify-between gap-2 text-xs">
                            <span className="flex min-w-0 items-center gap-1.5 text-muted-foreground">
                              <span className="size-2 shrink-0 rounded-full" style={{ backgroundColor: status.color }} />
                              <span className="truncate">{status.label}</span>
                            </span>
                            <span className="font-medium tabular-nums">{status.count}</span>
                          </li>
                        ))}
                      </ul>
                    </CardContent>
                  </Card>
                </div>

                <Card className="graphite-surface gap-0 border-border/70">
                  <CardHeader className="flex flex-row items-center justify-between gap-3 border-b border-border/70 px-4 py-4 sm:px-5">
                    <div className="space-y-1">
                      <CardTitle className="text-base">Student register</CardTitle>
                      <p className="text-xs text-muted-foreground">
                        {viewAllStatusFilter === "all"
                          ? "Attendance status for every active student"
                          : `Showing ${viewAllStatusFilter === "present" ? "present" : viewAllStatusFilter} students`}
                      </p>
                    </div>
                    <Badge variant="secondary" className="shrink-0 tabular-nums">{filteredViewAllRows.length} students</Badge>
                  </CardHeader>
                  <CardContent className="p-3 sm:p-4">
                    {filteredViewAllRows.length === 0 ? (
                      <EmptyState title="No students in this status" description="Choose another status card to see students." />
                    ) : (
                      <>
                        <ul className="space-y-2 sm:space-y-0 sm:divide-y sm:divide-border/60">
                          {visibleViewAllRows.map((row) => (<li key={row.id} className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border/60 px-3 py-2.5 shadow-[0_1px_2px_rgb(0_0_0/0.04)] sm:rounded-none sm:border-0 sm:px-2 sm:py-3 sm:shadow-none">
                            <div className="flex min-w-0 items-center gap-3">
                              <SmartImage src={row.memberPhoto} name={row.memberName ?? "Student"} className="size-9 shrink-0"/>
                              <div className="min-w-0">
                                <p className="truncate text-sm font-medium">{row.memberName ?? "Student"}</p>
                                {slotTimeOf(row) ? <p className="truncate text-xs text-muted-foreground">{slotTimeOf(row)}</p> : null}
                              </div>
                            </div>
                            <StatusChip status={row.attendanceStatus}/>
                          </li>))}
                        </ul>
                        <div className="mt-3 flex flex-col gap-3 border-t border-border/70 pt-3 sm:flex-row sm:items-center sm:justify-between">
                          <p className="text-xs text-muted-foreground">
                            Showing {(viewAllPage - 1) * ATTENDANCE_PAGE_SIZE + 1}–{Math.min(viewAllPage * ATTENDANCE_PAGE_SIZE, filteredViewAllRows.length)} of {filteredViewAllRows.length} students
                          </p>
                          <div className="flex items-center justify-between gap-2 sm:justify-end">
                            <Button size="sm" variant="outline" aria-label="Previous View All page" disabled={viewAllPage <= 1} onClick={() => setViewAllPage((page) => Math.max(1, page - 1))}>
                              <ChevronLeftIcon/> Previous
                            </Button>
                            <span className="text-xs text-muted-foreground tabular-nums">Page {viewAllPage} of {viewAllTotalPages}</span>
                            <Button size="sm" variant="outline" aria-label="Next View All page" disabled={viewAllPage >= viewAllTotalPages} onClick={() => setViewAllPage((page) => Math.min(viewAllTotalPages, page + 1))}>
                              Next <ChevronRightIcon/>
                            </Button>
                          </div>
                        </div>
                      </>
                    )}
                  </CardContent>
                </Card>
              </>
            )}
        </div>
      </TabsContent>
      </Tabs>

      <Dialog open={qrDialogOpen} onOpenChange={handleQrDialogOpenChange}>
        <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Mark attendance by student QR</DialogTitle>
            <DialogDescription>
              Scan the student's personal QR code. All enrolled classes are selected; class time does not limit attendance. Marking date: {markDate}.
            </DialogDescription>
          </DialogHeader>
          {qrStudent ? (
            <div className="space-y-4">
              <div className="flex items-center gap-3 rounded-lg border border-border/70 p-3">
                <SmartImage src={qrStudent.photoUrl} name={qrStudent.fullName ?? "Student"} className="size-10 shrink-0"/>
                <div className="min-w-0">
                  <p className="truncate font-medium">{qrStudent.fullName}</p>
                  <p className="text-sm text-muted-foreground">Student QR recognized</p>
                </div>
              </div>
              {qrClasses.length > 0 ? (
                <div className="space-y-2">
                  <p className="text-sm font-medium">Enrolled classes</p>
                  {qrClasses.map((classSlot) => (
                    <label key={classSlot.id} className="flex cursor-pointer items-center gap-3 rounded-md border p-3">
                      <Checkbox
                        checked={qrSlotIds.includes(classSlot.id)}
                        onCheckedChange={(checked) => setQrSlotIds((selected) => checked
                            ? [...new Set([...selected, classSlot.id])]
                            : selected.filter((slotId) => slotId !== classSlot.id))}
                        aria-label={`Select ${classSlot.name}`}
                        disabled={qrSaving}
                      />
                      <span className="text-sm">{classSlot.name}</span>
                    </label>
                  ))}
                </div>
              ) : (
                <p className="rounded-lg border border-border/70 p-3 text-sm text-muted-foreground">
                  No active enrolled classes were found for this student.
                </p>
              )}
              <DialogFooter className="flex-col-reverse gap-2 sm:flex-row">
                <Button type="button" variant="outline" onClick={clearQrStudent} disabled={qrSaving}>
                  Scan another student
                </Button>
                <Button type="button" onClick={markQrStudent} disabled={qrSlotIds.length === 0 || qrSaving}>
                  {qrSaving ? <Loader2Icon className="size-4 animate-spin"/> : <CheckIcon className="size-4"/>}
                  Mark present
                </Button>
              </DialogFooter>
            </div>
          ) : (
            <div className="space-y-3">
              <CameraScanner
                active={qrDialogOpen && !qrLookupLoading && !qrStudent}
                attempt={qrAttempt}
                onDecoded={handleStudentQrDecoded}
                onStatus={setQrCameraStatus}
              />
              {qrLookupLoading ? (
                <p className="flex items-center justify-center gap-2 text-sm text-muted-foreground">
                  <Loader2Icon className="size-4 animate-spin"/> Looking up student…
                </p>
              ) : qrCameraStatus.state === "error" ? (
                <p role="alert" className="text-sm text-destructive">{qrCameraStatus.message}</p>
              ) : (
                <p className="text-center text-sm text-muted-foreground">
                  {qrCameraStatus.state === "scanning" ? "Point the camera at the student's QR code." : "Starting camera…"}
                </p>
              )}
            </div>
          )}
        </DialogContent>
      </Dialog>

      <AttendanceCorrectionDialog record={editing} open={editing !== null} onOpenChange={(open) => {
            if (!open)
                setEditing(null);
        }} onSaved={() => {
            list.reload();
            summary.reload();
        }}/>
    </div>);
}
