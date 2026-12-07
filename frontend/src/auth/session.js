import { appMode, getAuthProvider, getDataService } from "@/data";
import { queryApi } from "@/data/api/queryApi";
import { authCheckFailed, authCheckStarted, authSessionChanged } from "@/store/authSlice";

const MUTATING_METHODS = new Set([
    "updateProfile", "updateSettings",
    "createMember", "updateMember", "deleteMember", "setMemberStatus",
    "enableStudentLogin",
    "renewMembership", "setMembershipStatus", "rotateQrToken",
    "createPlan", "updatePlan", "archivePlan",
    "checkInByToken", "checkInByMemberId", "recordCheckout", "correctAttendance", "remindCheckout",
    "createPayment", "refundPayment", "uploadPhoto", "changeMyPassword",
    "readMyReminders", "readMyReminder", "rotateGymQr", "updateTimeSlots",
    "updateCheckinSettings", "updateTheme", "gymScan", "checkinGym",
    "createStaff", "updateStaff", "archiveStaff", "deleteStaff",
    "assignStaffSlots", "assignStaffStudents",
    "createClass", "updateClass", "cancelClass", "enroll", "cancelEnrollment", "setEnrollmentStatus",
    "createClassSlot", "updateClassSlot", "archiveClassSlot", "deleteClassSlot", "enrollSlotStudent", "unenrollSlotStudent",
    "markClassAttendance", "markDemoAttendance", "markRosterAttendance",
    "markNotificationRead", "markAllNotificationsRead", "generateNotifications",
]);

export function setAuthSession(dispatch, session) {
    dispatch(queryApi.util.resetApiState());
    dispatch(authSessionChanged(session));
}

export function dataServiceFor(session, dispatch) {
    if (!session)
        return null;
    const service = getDataService(session);
    return new Proxy(service, {
        get(target, property) {
            const value = Reflect.get(target, property, target);
            if (typeof value !== "function")
                return value;
            if (!MUTATING_METHODS.has(property))
                return value.bind(target);
            return async (...args) => {
                const result = await value.apply(target, args);
                dispatch(queryApi.util.invalidateTags(["Data"]));
                return result;
            };
        },
    });
}

export async function refreshAuthSession(dispatch, mode = appMode()) {
    dispatch(authCheckStarted());
    if (mode === "unconfigured") {
        setAuthSession(dispatch, null);
        return;
    }
    try {
        const next = await getAuthProvider().getSession();
        setAuthSession(dispatch, next);
    }
    catch (err) {
        dispatch(queryApi.util.resetApiState());
        dispatch(authCheckFailed(err instanceof Error ? err.message : "Unable to verify your session."));
    }
}
