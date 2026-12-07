import { useCallback, useEffect } from "react";
import { useDispatch, useSelector } from "react-redux";
import { Navigate, useLocation } from "react-router-dom";
import { appMode, getAuthProvider } from "@/data";
import { applyTheme } from "@/lib/theme";
import { refreshAuthSession, setAuthSession } from "./session";
import { useAuth } from "./hooks";

export function AuthProvider({ children }) {
    const dispatch = useDispatch();
    const session = useSelector((state) => state.auth.session);
    const mode = appMode();
    const refresh = useCallback(() => refreshAuthSession(dispatch, mode), [dispatch, mode]);
    useEffect(() => {
        void refresh();
        if (mode === "unconfigured")
            return;
        const unsubscribe = getAuthProvider().onAuthChange((next) => {
            setAuthSession(dispatch, next);
        });
        const handleAuthExpired = () => setAuthSession(dispatch, null);
        window.addEventListener("kalamandir:auth-expired", handleAuthExpired);
        return () => {
            unsubscribe();
            window.removeEventListener("kalamandir:auth-expired", handleAuthExpired);
        };
    }, [dispatch, refresh, mode]);
    // Institute-wide theme (admin sets it in Manage Institute) drives the whole
    // platform — staff app + member portal + login screen.
    useEffect(() => {
        if (session?.gym?.themeMode || session?.gym?.themeAccent)
            applyTheme({ mode: session.gym.themeMode, accent: session.gym.themeAccent });
    }, [session?.gym?.themeMode, session?.gym?.themeAccent]);
    return children;
}

/** Route guard: redirects to /login (or setup) while the session resolves. */
export function RequireAuth({ children }) {
    const { session, loading, mode } = useAuth();
    const location = useLocation();
    if (mode === "unconfigured")
        return <Navigate to="/login" replace/>;
    if (loading) {
        return (<div className="flex min-h-dvh items-center justify-center bg-background">
        <div className="flex flex-col items-center gap-3 text-muted-foreground">
          <div className="size-8 animate-spin rounded-full border-2 border-primary border-t-transparent"/>
          <p className="text-sm">Verifying your session…</p>
        </div>
      </div>);
    }
    if (!session)
        return <Navigate to="/login" state={{ from: location.pathname }} replace/>;
    return <>{children}</>;
}
