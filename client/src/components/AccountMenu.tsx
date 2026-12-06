import { useEffect, useId, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { useAuth } from "../context/AuthContext";
import NavIcon from "./motion/NavIcon";

const focusRing =
  "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-qp-accent focus-visible:ring-offset-2 focus-visible:ring-offset-qp-bg";

const initialsOf = (name?: string) =>
  name
    ? name
        .split(" ")
        .map((w) => w[0])
        .join("")
        .slice(0, 2)
        .toUpperCase()
    : "?";

// Avatar button in the header that opens a small menu with the account's name,
// email and Sign out. Closes on Escape, on a click outside, or after choosing.
export default function AccountMenu() {
  const { user, logout } = useAuth();
  const [open, setOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const itemRef = useRef<HTMLButtonElement>(null);
  const menuId = useId();

  useEffect(() => {
    if (!open) return;
    itemRef.current?.focus();
    const onPointer = (e: PointerEvent) => {
      if (!wrapRef.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setOpen(false);
        buttonRef.current?.focus();
      }
    };
    document.addEventListener("pointerdown", onPointer);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onPointer);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const firstName = user?.name?.split(" ")[0] ?? "Account";

  return (
    <div ref={wrapRef} className="relative">
      <button
        ref={buttonRef}
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        aria-label={`Account menu, ${user?.name ?? "signed in"}`}
        className={`flex h-10 items-center gap-2 rounded-full border border-qp-line pl-1 pr-1 text-[14px] font-semibold text-qp-ink transition-colors hover:bg-qp-track sm:pr-2.5 ${focusRing}`}
      >
        <span
          aria-hidden="true"
          className="grid h-[30px] w-[30px] shrink-0 place-items-center rounded-full bg-[color:color-mix(in_srgb,var(--qp-accent)_18%,transparent)] font-brand-mono text-[11px] font-bold text-qp-accent-ink"
        >
          {initialsOf(user?.name)}
        </span>
        <span className="hidden max-w-[9rem] truncate sm:block">{firstName}</span>
        <svg
          width="14"
          height="14"
          viewBox="0 0 16 16"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
          className={`hidden text-qp-muted transition-transform duration-200 sm:block ${open ? "rotate-180" : ""}`}
        >
          <path d="M4 6l4 4 4-4" />
        </svg>
      </button>

      <AnimatePresence>
        {open && (
          <motion.div
            id={menuId}
            role="menu"
            aria-label="Account"
            initial={{ opacity: 0, scale: 0.96, y: -4 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: -4, transition: { duration: 0.12 } }}
            transition={{ duration: 0.16, ease: [0.23, 1, 0.32, 1] }}
            className="absolute right-0 top-[calc(100%+8px)] z-[60] w-64 origin-top-right rounded-[14px] border border-qp-line bg-qp-bg p-1.5 shadow-[0_16px_40px_-16px_rgba(0,0,0,.45)]"
          >
            <div className="px-3 pb-2.5 pt-2">
              <p className="truncate text-[15px] font-semibold text-qp-ink">{user?.name}</p>
              {user?.email && <p className="truncate text-[13px] text-qp-muted">{user.email}</p>}
            </div>
            <div className="mx-1.5 mb-1.5 h-px bg-qp-line" />
            <button
              ref={itemRef}
              type="button"
              role="menuitem"
              onClick={() => {
                setOpen(false);
                logout();
              }}
              className={`group flex h-10 w-full items-center gap-2.5 rounded-[9px] px-3 text-[15px] font-medium text-qp-ink transition-colors hover:bg-qp-track focus-visible:bg-qp-track focus-visible:outline-none`}
            >
              <NavIcon name="logout" size={17} />
              Sign out
            </button>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
