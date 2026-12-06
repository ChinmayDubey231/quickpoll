import { useEffect, useRef, useState, type ReactNode } from "react";
import { Link, useLocation } from "react-router-dom";
import { MotionConfig, motion, type Transition } from "framer-motion";
import { useAuth } from "../context/AuthContext";
import api from "../utils/api";
import type { PollDTO } from "../types/api";
import Logo from "./Logo";
import NavIcon, { type NavIconName } from "./motion/NavIcon";
import ThemeButton from "./ThemeButton";
import AccountMenu from "./AccountMenu";

const focusRing =
  "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-qp-accent focus-visible:ring-offset-2 focus-visible:ring-offset-qp-bg";

// The active-tab underline glides between tabs rather than jumping
const navSpring: Transition = { type: "spring", stiffness: 400, damping: 32 };

// Refetch the live-poll count on navigation, but not more often than this
const LIVE_REFRESH_MS = 30_000;

const isLive = (p: PollDTO) => p.isOpen && !(p.expiresAt && new Date(p.expiresAt) < new Date());

// How many of the signed-in user's polls are taking votes right now. Shown as a
// badge on the Dashboard tab so a running poll is visible from every page.
function useLiveCount(enabled: boolean, pathname: string) {
  const [count, setCount] = useState(0);
  const lastFetch = useRef(0);

  useEffect(() => {
    if (!enabled) {
      setCount(0);
      return;
    }
    if (Date.now() - lastFetch.current < LIVE_REFRESH_MS) return;
    lastFetch.current = Date.now();
    let cancelled = false;
    api
      .get<PollDTO[]>("/polls")
      .then((r) => {
        if (!cancelled) setCount(r.data.filter(isLive).length);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [enabled, pathname]);

  return count;
}

function LiveBadge({ count }: { count: number }) {
  return (
    <span className="flex h-5 items-center gap-[5px] rounded-full bg-[color:color-mix(in_srgb,var(--qp-accent)_16%,transparent)] px-2 text-xs font-semibold text-qp-accent-ink">
      <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-qp-accent" />
      {count} live
    </span>
  );
}

// One top bar for every signed-in screen: logo, Dashboard / Discover tabs, New
// poll, theme and the account menu. Below lg the tabs move to a bottom bar.
// The header is 64px tall, which is what <main> offsets itself by; the bottom
// bar is h-16 so pages can pin their own bars just above it (bottom-16).
export default function Layout({ children }: { children: ReactNode }) {
  const { isLoggedIn } = useAuth();
  const { pathname } = useLocation();
  const liveCount = useLiveCount(isLoggedIn, pathname);

  // The shell itself no longer uses Material Symbols, but the pages inside do;
  // start fetching the font now so their icons don't flash as ligature text.
  useEffect(() => {
    document.fonts?.load('24px "Material Symbols Outlined"').catch(() => {});
  }, []);

  // Straight to where "/" would redirect. The "/" route sits outside this
  // shell's layout route, so linking there unmounts the header for the
  // redirect and remounts it, replaying its entrance animation.
  const home = isLoggedIn ? "/dashboard" : "/login";

  const tabs: Array<{ label: string; path: string; badge?: ReactNode }> = isLoggedIn
    ? [
        { label: "Dashboard", path: "/dashboard", badge: liveCount > 0 ? <LiveBadge count={liveCount} /> : null },
        { label: "Discover", path: "/discover" },
      ]
    : [{ label: "Discover", path: "/discover" }];

  const bottomItems: Array<{ icon: NavIconName; label: string; path: string; dot?: boolean }> = isLoggedIn
    ? [
        { icon: "dashboard", label: "Dashboard", path: "/dashboard", dot: liveCount > 0 },
        { icon: "create", label: "New poll", path: "/create" },
        { icon: "discover", label: "Discover", path: "/discover" },
      ]
    : [{ icon: "discover", label: "Discover", path: "/discover" }];

  return (
    <MotionConfig reducedMotion="user">
      <div className="qp-ui min-h-screen bg-qp-bg">
        <motion.header
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ duration: 0.2, ease: "easeOut" }}
          className="fixed inset-x-0 top-0 z-50 flex h-16 items-center gap-6 border-b border-qp-line bg-qp-bg px-[clamp(16px,2.5vw,32px)] font-brand text-qp-ink"
        >
          <Link to={home} className={`flex shrink-0 items-center gap-2.5 rounded-lg ${focusRing}`}>
            <Logo size={28} />
            <span className="text-lg font-bold tracking-[-0.02em]">QuickPoll</span>
          </Link>

          <nav aria-label="Main" className="hidden h-full items-stretch gap-1 lg:flex">
            {tabs.map((tab) => {
              const active = pathname === tab.path;
              return (
                <Link
                  key={tab.path}
                  to={tab.path}
                  aria-current={active ? "page" : undefined}
                  className={`relative flex items-center gap-2 rounded-md px-3 text-[15px] font-semibold ${focusRing} ${
                    active ? "text-qp-ink" : "text-qp-muted transition-colors hover:text-qp-ink"
                  }`}
                >
                  {tab.label}
                  {tab.badge}
                  {active && (
                    <motion.span
                      layoutId="nav-underline"
                      transition={navSpring}
                      className="absolute inset-x-3 bottom-0 h-[2px] rounded-full bg-qp-accent"
                    />
                  )}
                </Link>
              );
            })}
          </nav>

          <div className="ml-auto flex items-center gap-2">
            {isLoggedIn && (
              <>
                <Link
                  to="/create"
                  className={`group/btn hidden h-[38px] items-center gap-1.5 rounded-[10px] bg-qp-accent px-3.5 text-[14px] font-semibold text-qp-accent-fg [transition:filter_.2s,transform_.12s] hover:brightness-110 active:scale-[.97] lg:flex ${focusRing}`}
                >
                  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true" className="transition-transform duration-300 ease-out motion-safe:group-hover/btn:rotate-90">
                    <path d="M12 5v14M5 12h14" />
                  </svg>
                  New poll
                </Link>
                <span aria-hidden="true" className="mx-1.5 hidden h-6 w-px bg-qp-line lg:block" />
              </>
            )}
            <ThemeButton />
            {isLoggedIn ? (
              <AccountMenu />
            ) : (
              <Link
                to="/login"
                className={`flex h-10 items-center rounded-[10px] px-4 text-[15px] font-semibold text-qp-accent-ink transition-colors hover:bg-qp-track ${focusRing}`}
              >
                Log in
              </Link>
            )}
          </div>
        </motion.header>

        <main className="px-[clamp(20px,4vw,56px)] pb-24 pt-20 lg:pb-16">
          <div className="mx-auto max-w-[1120px]">{children}</div>
        </main>

        {/* Fixed at h-16 so pages can pin their own bars just above it (bottom-16) */}
        <nav
          aria-label="Main"
          className="fixed inset-x-0 bottom-0 z-50 flex h-16 items-center justify-around border-t border-qp-line bg-qp-bg px-4 font-brand lg:hidden"
        >
          {bottomItems.map((item) => {
            const active = pathname === item.path;
            const create = item.path === "/create";
            return (
              <Link
                key={item.path}
                to={item.path}
                aria-current={active ? "page" : undefined}
                className={`relative flex min-w-[72px] flex-col items-center gap-0.5 rounded-lg px-3 py-1 ${focusRing} ${
                  active ? "text-qp-ink" : "text-qp-muted transition-colors hover:text-qp-ink"
                }`}
              >
                {active && !create && (
                  <motion.span
                    layoutId="nav-active-mobile"
                    transition={navSpring}
                    className="absolute inset-0 rounded-lg bg-qp-track"
                  />
                )}
                <span
                  className={`relative grid place-items-center ${
                    create ? "h-7 w-11 rounded-[9px] bg-qp-accent text-qp-accent-fg" : ""
                  }`}
                >
                  <NavIcon name={item.icon} active={active} size={create ? 18 : 22} />
                  {item.dot && (
                    <span className="absolute -right-1 -top-0.5 h-2 w-2 rounded-full bg-qp-accent ring-2 ring-qp-bg">
                      <span className="sr-only">{liveCount} live</span>
                    </span>
                  )}
                </span>
                <span className="relative text-[11px] font-semibold">{item.label}</span>
              </Link>
            );
          })}
        </nav>
      </div>
    </MotionConfig>
  );
}
