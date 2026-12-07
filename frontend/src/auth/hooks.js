import { useCallback, useMemo } from "react";
import { useDispatch, useSelector } from "react-redux";
import { toast } from "sonner";
import { appMode, getAuthProvider } from "@/data";
import { dataServiceFor, refreshAuthSession, setAuthSession } from "./session";

export function useAuth() {
    const dispatch = useDispatch();
    const { session, loading, error } = useSelector((state) => state.auth);
    const mode = appMode();
    const data = useMemo(() => dataServiceFor(session, dispatch), [session, dispatch]);
    const refresh = useCallback(() => refreshAuthSession(dispatch, mode), [dispatch, mode]);
    const signIn = useCallback(async (credentials) => {
        const next = await getAuthProvider().signIn(credentials);
        setAuthSession(dispatch, next);
        toast.success(`Welcome back, ${next.profile.fullName.split(" ")[0]}`);
        return next;
    }, [dispatch]);
    const requestPasswordResetOtp = useCallback((email) => {
        return getAuthProvider().requestPasswordResetOtp(email);
    }, []);
    const verifyPasswordResetOtp = useCallback((email, code) => {
        return getAuthProvider().verifyPasswordResetOtp(email, code);
    }, []);
    const resetPasswordWithOtp = useCallback((input) => {
        return getAuthProvider().resetPasswordWithOtp(input);
    }, []);
    const signOut = useCallback(async () => {
        await getAuthProvider().signOut();
        setAuthSession(dispatch, null);
        toast.info("Signed out");
    }, [dispatch]);
    return {
        session,
        data,
        loading,
        error,
        mode,
        signIn,
        requestPasswordResetOtp,
        verifyPasswordResetOtp,
        resetPasswordWithOtp,
        signOut,
        refresh,
    };
}

export function useSession() {
    const { session } = useAuth();
    if (!session)
        throw new Error("No active session");
    return session;
}

export function useData() {
    const dispatch = useDispatch();
    const session = useSelector((state) => state.auth.session);
    const data = useMemo(() => dataServiceFor(session, dispatch), [session, dispatch]);
    if (!data)
        throw new Error("Data service is unavailable");
    return data;
}
