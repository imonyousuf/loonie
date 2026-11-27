import { useAuthActions } from "@convex-dev/auth/react";
import { useConvexAuth, useMutation, useQuery } from "convex/react";
import { lazy, Suspense, useEffect, useRef, useState } from "react";
import { Navigate, Route, Routes, useNavigate } from "react-router-dom";
import { api } from "../convex/_generated/api";
import { message } from "./lib/errors";
import { useToday } from "./lib/today";
import { Bills } from "./pages/Bills";
import { Fund } from "./pages/Fund";
import { Landing } from "./pages/Landing";
import { Owed } from "./pages/Owed";
import { Payday } from "./pages/Payday";
import { Settings } from "./pages/Settings";
import { Shell } from "./pages/Shell";
import { SignIn } from "./pages/SignIn";
import { Welcome } from "./pages/Welcome";

// the statement reader brings in the PDF library, so it loads only when someone opens Spending
const Spending = lazy(() => import("./pages/Spending").then((m) => ({ default: m.Spending })));

export const Loading = () => <div className="loading" role="status"><div className="spinner" /><span className="sr">Loading</span></div>;

export function App() {
  return (
    <Routes>
      <Route path="/" element={<Landing />} />
      <Route path="/signin" element={<SignIn />} />
      <Route path="/demo" element={<Demo />} />
      <Route path="/welcome" element={<Welcome />} />
      <Route path="/app" element={<Shell />}>
        <Route index element={<Payday />} />
        <Route path="bills" element={<Bills />} />
        <Route path="owed" element={<Owed />} />
        <Route path="fund" element={<Fund />} />
        <Route path="spending" element={<Suspense fallback={<Loading />}><Spending /></Suspense>} />
        <Route path="settings" element={<Settings />} />
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}

/** Opens the demo: signs the visitor in as a guest, fills the account with sample data, and goes to the app. */
function Demo() {
  const { isLoading, isAuthenticated } = useConvexAuth();
  const { signIn } = useAuthActions();
  const me = useQuery(api.profile.me, isAuthenticated ? {} : "skip");
  const start = useMutation(api.demo.start);
  const navigate = useNavigate();
  const today = useToday();
  const began = useRef(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (isLoading || error) return;
    if (!isAuthenticated) {
      if (began.current) return;
      began.current = true;
      signIn("anonymous").catch((e) => setError(message(e)));
      return;
    }
    if (me === undefined || me === null) return;
    if (me.profile) { navigate("/app", { replace: true }); return; }
    if (!me.guest) { navigate("/welcome", { replace: true }); return; }
    start({ today }).catch((e) => setError(message(e)));
  }, [isLoading, isAuthenticated, me, error, signIn, start, navigate, today]);

  if (error) return <div className="loading"><div className="empty"><h3>The demo couldn't start</h3><p>{error}</p><a className="btn" href="/">Back to the home page</a></div></div>;
  return <div className="loading" role="status"><div style={{ display: "grid", gap: 14, justifyItems: "center" }}><div className="spinner" /><p className="muted">Setting up a sample account</p></div></div>;
}
