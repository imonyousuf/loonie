import { setPrefs, useTheme } from "../lib/prefs";
import { IconMoon, IconSun } from "./icons";

/** One tap between light and dark. Settings also offers "match my device". */
export function ThemeToggle() {
  const theme = useTheme();
  const next = theme === "dark" ? "light" : "dark";
  return (
    <button className="icon-btn" onClick={() => setPrefs({ theme: next })} aria-label={`Switch to ${next} mode`} title={`Switch to ${next} mode`}>
      {theme === "dark" ? <IconSun width={20} height={20} /> : <IconMoon width={20} height={20} />}
    </button>
  );
}
