import { useAuthActions } from "@convex-dev/auth/react";
import { useConvexAuth, useQuery } from "convex/react";
import { Link, Navigate, NavLink, Outlet, useNavigate } from "react-router-dom";
import { api } from "../../convex/_generated/api";
import { Loading } from "../App";
import { Buddy } from "../ui/Buddy";
import { ThemeToggle } from "../ui/ThemeToggle";
import { IconBills, IconFund, IconGear, IconOwed, IconPay, IconSpend, Logo } from "../ui/icons";

const NAV = [
  { to: "/app", label: "Payday", icon: <IconPay />, end: true },
  { to: "/app/bills", label: "Bills", icon: <IconBills />, kind: "k-bills" },
  { to: "/app/owed", label: "Owed", icon: <IconOwed />, kind: "k-owed" },
  { to: "/app/fund", label: "Fund", icon: <IconFund />, kind: "k-emergency" },
  { to: "/app/spending", label: "Spending", icon: <IconSpend /> },
];

/** The signed-in frame: a sidebar on a computer, a tab bar on a phone. Sends people who aren't ready elsewhere. */
export function Shell() {
  const { isLoading, isAuthenticated } = useConvexAuth();
  const me = useQuery(api.profile.me, isAuthenticated ? {} : "skip");
  const { signOut } = useAuthActions();
  const navigate = useNavigate();

  if (isLoading) return <Loading />;
  if (!isAuthenticated) return <Navigate to="/signin" replace />;
  if (me === undefined) return <Loading />;
  if (me === null) return <Navigate to="/signin" replace />;
  if (!me.profile) return <Navigate to={me.guest ? "/demo" : "/welcome"} replace />;

  const leave = async () => { await signOut(); navigate("/", { replace: true }); };
  return (
    <div className="shell">
      <aside className="side">
        <Link to="/app" className="brand"><Logo />Loonie</Link>
        <nav className="nav" aria-label="Main">
          {NAV.map((n) => <NavLink key={n.to} to={n.to} end={n.end} className={"kind" in n ? n.kind : undefined}><span className="nav-icon">{n.icon}</span>{n.label}</NavLink>)}
          <NavLink to="/app/settings" className="nav-settings"><span className="nav-icon"><IconGear /></span>Settings</NavLink>
        </nav>
        <Buddy />
        <div className="side-foot">
          <div className="who"><span>{me.guest ? "Demo account" : me.email}</span><ThemeToggle /></div>
          <button className="btn quiet sm" onClick={leave}>{me.guest ? "Leave the demo" : "Sign out"}</button>
        </div>
      </aside>
      <div>
        <header className="top">
          <Link to="/app" className="brand"><Logo />Loonie</Link>
          <div className="actions"><ThemeToggle /><Link to="/app/settings" className="icon-btn" aria-label="Settings"><IconGear width={22} height={22} /></Link></div>
        </header>
        <main className="main">
          {me.guest && (
            <div className="banner">
              <span>You're looking at a demo with sample data. It's deleted after a day.</span>
              <button className="link" onClick={async () => { await signOut(); navigate("/signin?new=1"); }}>Create your own account</button>
            </div>
          )}
          <Outlet />
        </main>
      </div>
    </div>
  );
}
