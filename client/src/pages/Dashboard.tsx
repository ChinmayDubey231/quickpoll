import { useCallback, useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { isAxiosError } from "axios";
import { AnimatePresence, motion, type Transition } from "framer-motion";
import api from "../utils/api";
import RollingNumber from "../components/motion/RollingNumber";
import QpToast, { useQpToast } from "../components/QpToast";
import { fadeUp, springy, staggerContainer } from "../components/motion/variants";
import type { PollDTO } from "../types/api";

type PollStatus = "live" | "expired" | "closed";
type FilterKey = "all" | "live" | "ended";

// Deleting removes the row at once; the request is held back this long so Undo can cancel it
const UNDO_MS = 5000;
const COPIED_MS = 1600;

const easeOut = [0.2, 0.8, 0.2, 1] as const;
const rowExit: Transition = { duration: 0.28, ease: easeOut };

const focusRing =
  "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-qp-accent focus-visible:ring-offset-2 focus-visible:ring-offset-qp-bg";

const FILTERS: Array<{ key: FilterKey; label: string; match: (s: PollStatus) => boolean }> = [
  { key: "all", label: "All", match: () => true },
  { key: "live", label: "Live", match: (s) => s === "live" },
  { key: "ended", label: "Ended", match: (s) => s !== "live" },
];

// "expired" shows as Ended: the poll reached its scheduled end. "closed" means
// its creator closed it by hand, before any scheduled end.
const statusOf = (poll: PollDTO): PollStatus => {
  const ends = poll.expiresAt ? new Date(poll.expiresAt).getTime() : null;
  if (!poll.isOpen) return ends !== null && new Date(poll.updatedAt).getTime() >= ends - 60_000 ? "expired" : "closed";
  if (ends !== null && ends < Date.now()) return "expired";
  return "live";
};

const errorMessage = (err: unknown, fallback: string): string =>
  (isAxiosError(err) && err.response?.data?.message) || fallback;

const formatDate = (iso: string) =>
  new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });

/* ---------------------------------- icons ---------------------------------- */

// Hover flourishes are keyed to the nearest named group — `group/icon` on the row
// actions, `group/btn` on the header buttons — so they play from the whole button.

const svgProps = {
  width: 18,
  height: 18,
  viewBox: "0 0 24 24",
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 1.8,
  strokeLinecap: "round" as const,
  strokeLinejoin: "round" as const,
  "aria-hidden": true,
};

const iconMotion = "transition-transform duration-300 ease-out";
// SVG children rotate/scale around their own box rather than the viewBox origin
const ownBox = "[transform-box:fill-box]";

function LinkIcon() {
  return (
    <svg {...svgProps} className={`${iconMotion} motion-safe:group-hover/icon:-rotate-12`}>
      <path d="M10 14a4 4 0 0 0 5.66 0l3-3a4 4 0 0 0-5.66-5.66l-1 1" />
      <path d="M14 10a4 4 0 0 0-5.66 0l-3 3a4 4 0 0 0 5.66 5.66l1-1" />
    </svg>
  );
}

function CheckIcon() {
  return (
    <svg {...svgProps} strokeWidth={2.2}>
      <motion.path
        d="M20 6 9 17l-5-5"
        initial={{ pathLength: 0 }}
        animate={{ pathLength: 1 }}
        transition={{ duration: 0.3, ease: "easeOut" }}
      />
    </svg>
  );
}

function CloseIcon() {
  return (
    <svg {...svgProps} className="transition-transform duration-500 ease-out motion-safe:group-hover/icon:rotate-90">
      <circle cx="12" cy="12" r="9" />
      <path d="m5.7 5.7 12.6 12.6" />
    </svg>
  );
}

function TrashIcon() {
  return (
    <svg {...svgProps}>
      {/* The lid tips open on hover */}
      <g
        className={`origin-bottom-left ${ownBox} ${iconMotion} motion-safe:group-hover/icon:-translate-y-px motion-safe:group-hover/icon:-rotate-[8deg]`}
      >
        <path d="M4 7h16" />
        <path d="M9 7V4h6v3" />
      </g>
      <path d="M6 7l1 12a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-12" />
      <path d="M10 11v6M14 11v6" />
    </svg>
  );
}

function DownloadIcon() {
  return (
    <svg {...svgProps} width={17} height={17}>
      <path d="M12 3v12m0 0-4-4m4 4 4-4" className={`${iconMotion} motion-safe:group-hover/btn:translate-y-[2px]`} />
      <path d="M4 17v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2" />
    </svg>
  );
}

/* ------------------------------- building blocks ------------------------------- */

const DAY_MS = 86_400_000;
const HOUR_MS = 3_600_000;

const pluralize = (n: number, word: string) => `${n} ${n === 1 ? word : `${word}s`}`;

// "open 79 days", "open 5 hours", "open a few minutes"
const openFor = (iso: string) => {
  const ms = Date.now() - new Date(iso).getTime();
  if (ms >= DAY_MS) return `open ${pluralize(Math.floor(ms / DAY_MS), "day")}`;
  if (ms >= HOUR_MS) return `open ${pluralize(Math.floor(ms / HOUR_MS), "hour")}`;
  return "open a few minutes";
};

const closesIn = (iso: string | null) => {
  if (!iso) return "no closing time";
  const ms = new Date(iso).getTime() - Date.now();
  if (ms <= 0) return "closing now";
  if (ms >= DAY_MS) return `closes in ${pluralize(Math.round(ms / DAY_MS), "day")}`;
  if (ms >= HOUR_MS) return `closes in ${pluralize(Math.round(ms / HOUR_MS), "hour")}`;
  return `closes in ${pluralize(Math.max(1, Math.round(ms / 60_000)), "minute")}`;
};

const POLL_TYPE_LABEL: Record<PollDTO["pollType"], string> = {
  single: "single choice",
  multi: "pick any",
  ranked: "ranked choice",
};

// Options with their counts, most votes first (first choices for ranked polls)
const standingsOf = (poll: PollDTO) => {
  const counts = new Map((poll.counts ?? []).map((c) => [c.optionIndex, c.count]));
  return poll.options
    .map((o, i) => ({ text: o.text, index: i, count: counts.get(i) ?? 0 }))
    .sort((a, b) => b.count - a.count || a.index - b.index);
};

const pct = (count: number, total: number) => (total ? Math.round((count / total) * 100) : 0);

// One line saying who is winning or won, e.g. "Leading: Next.js · 47%" or
// "Winner: Clerk or Auth0 · 34% · ended on schedule"
const outcomeOf = (poll: PollDTO, status: PollStatus): string => {
  const total = poll.totalVotes ?? 0;
  const ending = status === "expired" ? " · ended on schedule" : status === "closed" ? " · closed by you" : "";
  if (total === 0) return status === "live" ? "No votes yet" : `No votes${ending}`;

  if (poll.pollType === "ranked") {
    const w = poll.finalResult?.winnerIndex;
    if (status !== "live" && w != null && poll.options[w]) return `Winner: ${poll.options[w].text} · instant runoff${ending}`;
    const [first] = standingsOf(poll);
    return `Most first choices: ${first.text} · ${pct(first.count, total)}%${ending}`;
  }

  const standings = standingsOf(poll);
  const top = standings[0].count;
  const leaders = standings.filter((s) => s.count === top).map((s) => s.text);
  const who = leaders.length > 1 ? `Tied: ${leaders.slice(0, 2).join(" and ")}` : `${status === "live" ? "Leading" : "Winner"}: ${leaders[0]}`;
  const share = poll.pollType === "multi" ? `picked by ${pct(top, total)}%` : `${pct(top, total)}%`;
  return `${who} · ${share}${ending}`;
};

const STATUS_LABEL: Record<PollStatus, string> = { live: "Live", expired: "Ended", closed: "Closed" };

function StatusChip({ status }: { status: PollStatus }) {
  const live = status === "live";
  return (
    <span
      className={`flex h-7 w-[76px] flex-none items-center justify-center gap-1.5 rounded-full text-[13px] font-semibold ${
        live
          ? "bg-[color:color-mix(in_srgb,var(--qp-accent)_16%,transparent)] text-qp-accent-ink"
          : "bg-qp-track text-qp-muted"
      }`}
    >
      {live && <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-qp-accent motion-safe:animate-qp-pulse" />}
      {STATUS_LABEL[status]}
    </span>
  );
}

function DotsIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <circle cx="5" cy="12" r="1.7" />
      <circle cx="12" cy="12" r="1.7" />
      <circle cx="19" cy="12" r="1.7" />
    </svg>
  );
}

interface MenuAction {
  label: string;
  icon: ReactNode;
  onSelect: () => void;
  danger?: boolean;
  disabled?: boolean;
}

// "More" button on a poll row: Copy link, Close poll, Delete. Arrow keys move
// between items; Escape or a click outside closes it and returns focus.
function RowMenu({ label, actions }: { label: string; actions: MenuAction[] }) {
  const [open, setOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const itemRefs = useRef<Array<HTMLButtonElement | null>>([]);

  useEffect(() => {
    if (!open) return;
    itemRefs.current[0]?.focus();
    const onPointer = (e: PointerEvent) => {
      if (!wrapRef.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", onPointer);
    return () => document.removeEventListener("pointerdown", onPointer);
  }, [open]);

  const onMenuKey = (e: KeyboardEvent) => {
    const items = itemRefs.current.filter((el): el is HTMLButtonElement => !!el && !el.disabled);
    const i = items.indexOf(document.activeElement as HTMLButtonElement);
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      const next = e.key === "ArrowDown" ? (i + 1) % items.length : (i - 1 + items.length) % items.length;
      items[next]?.focus();
    } else if (e.key === "Escape" || e.key === "Tab") {
      if (e.key === "Escape") e.preventDefault();
      setOpen(false);
      buttonRef.current?.focus();
    }
  };

  return (
    <div ref={wrapRef} className="relative">
      <button
        ref={buttonRef}
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={label}
        className={`grid h-10 w-10 place-items-center rounded-[10px] text-qp-muted transition-colors hover:bg-qp-track hover:text-qp-ink ${
          open ? "bg-qp-track text-qp-ink" : ""
        } ${focusRing}`}
      >
        <DotsIcon />
      </button>
      <AnimatePresence>
        {open && (
          <motion.div
            role="menu"
            aria-label={label}
            onKeyDown={onMenuKey}
            initial={{ opacity: 0, scale: 0.96, y: -4 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: -4, transition: { duration: 0.12 } }}
            transition={{ duration: 0.16, ease: [0.23, 1, 0.32, 1] }}
            className="absolute right-0 top-[calc(100%+6px)] z-30 w-52 origin-top-right rounded-[12px] border border-qp-line bg-qp-bg p-1.5 shadow-[0_16px_40px_-16px_rgba(0,0,0,.45)]"
          >
            {actions.map((a, i) => (
              <button
                key={a.label}
                ref={(el) => {
                  itemRefs.current[i] = el;
                }}
                type="button"
                role="menuitem"
                disabled={a.disabled}
                onClick={() => {
                  setOpen(false);
                  a.onSelect();
                }}
                className={`group/icon flex h-10 w-full items-center gap-2.5 rounded-[8px] px-2.5 text-[15px] font-medium transition-colors focus-visible:outline-none disabled:opacity-40 ${
                  a.danger
                    ? "text-qp-error hover:bg-qp-errbg focus-visible:bg-qp-errbg"
                    : "text-qp-ink hover:bg-qp-track focus-visible:bg-qp-track"
                }`}
              >
                {a.icon}
                {a.label}
              </button>
            ))}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

interface PollRowProps {
  poll: PollDTO;
  status: PollStatus;
  index: number;
  closing: boolean;
  onCopy: () => void;
  onClose: () => void;
  onDelete: () => void;
}

function PollRow({ poll, status, index, closing, onCopy, onClose, onDelete }: PollRowProps) {
  const votes = poll.totalVotes ?? 0;
  const live = status === "live";
  const actions: MenuAction[] = [
    { label: "Copy link", icon: <LinkIcon />, onSelect: onCopy },
    ...(live ? [{ label: "Close poll", icon: <CloseIcon />, onSelect: onClose, disabled: closing }] : []),
    { label: "Delete", icon: <TrashIcon />, onSelect: onDelete, danger: true },
  ];

  return (
    <motion.div
      layout="position"
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0, transition: { ...springy, delay: Math.min(index, 6) * 0.04 } }}
      // Collapses in place so the rows below slide up rather than jump
      exit={{ opacity: 0, x: -16, height: 0, paddingTop: 0, paddingBottom: 0, transition: rowExit }}
      // The hover fill bleeds 12px past the list; the divider (::after) stays flush with it
      className="relative -mx-3 flex flex-wrap items-center gap-x-6 gap-y-3 rounded-[10px] px-3 py-5 transition-colors after:absolute after:inset-x-3 after:bottom-0 after:h-px after:bg-qp-line hover:bg-qp-panel"
    >
      <StatusChip status={status} />

      <div className="flex min-w-0 flex-[1_1_300px] flex-col gap-1.5">
        <Link
          to={`/poll/${poll._id}`}
          className={`rounded text-[17px] font-semibold tracking-[-0.01em] text-qp-ink hover:underline sm:truncate ${focusRing}`}
        >
          {poll.question}
        </Link>
        <span className="text-sm text-qp-muted">{outcomeOf(poll, status)}</span>
      </div>

      <span className="flex items-baseline gap-1.5 whitespace-nowrap text-sm text-qp-muted tabular-nums">
        <RollingNumber value={votes} className="text-[15px] font-semibold text-qp-ink" />
        {votes === 1 ? "vote" : "votes"}
      </span>

      <div className="ml-auto flex items-center gap-1.5">
        <Link
          to={`/polls/${poll._id}/analytics`}
          className={`flex h-10 items-center rounded-[10px] border border-qp-fieldline px-3.5 text-sm font-semibold text-qp-ink transition-colors hover:border-qp-ink hover:bg-qp-track ${focusRing}`}
        >
          Results
        </Link>
        <RowMenu label={`More actions for “${poll.question}”`} actions={actions} />
      </div>
    </motion.div>
  );
}

interface LiveCardProps {
  poll: PollDTO;
  moreLive: number;
  copied: boolean;
  closing: boolean;
  onCopy: () => void;
  onClose: () => void;
}

// The newest live poll, with its standings and what you need while it runs
function LiveCard({ poll, moreLive, copied, closing, onCopy, onClose }: LiveCardProps) {
  const total = poll.totalVotes ?? 0;
  const standings = standingsOf(poll);
  const shown = standings.slice(0, 4);
  const hidden = standings.length - shown.length;
  const ranked = poll.pollType === "ranked";

  return (
    <motion.section
      variants={fadeUp}
      aria-labelledby="live-poll-title"
      className="mt-9 flex flex-wrap gap-8 rounded-2xl border border-[color:color-mix(in_srgb,var(--qp-accent)_30%,transparent)] bg-[color:color-mix(in_srgb,var(--qp-accent)_6%,var(--qp-bg))] p-6 sm:p-7"
    >
      <div className="flex min-w-0 flex-[1_1_320px] flex-col gap-3.5">
        <p className="flex items-center gap-2 text-sm font-semibold text-qp-accent-ink">
          <span aria-hidden="true" className="h-2 w-2 rounded-full bg-qp-accent motion-safe:animate-qp-pulse" />
          Live now · {openFor(poll.createdAt)} · {closesIn(poll.expiresAt)}
        </p>
        <h2 id="live-poll-title" className="text-[26px] font-semibold leading-tight tracking-[-0.02em] [text-wrap:balance]">
          <Link to={`/poll/${poll._id}`} className={`rounded hover:underline ${focusRing}`}>
            {poll.question}
          </Link>
        </h2>
        <p className="text-[15px] text-qp-muted">
          <span className="font-semibold text-qp-ink tabular-nums">{total}</span> {total === 1 ? "vote" : "votes"} ·{" "}
          {POLL_TYPE_LABEL[poll.pollType]} · {poll.isPublic ? "listed on Discover" : "link only"}
        </p>
        <div className="mt-auto flex flex-wrap gap-2.5 pt-2">
          <Link
            to={`/polls/${poll._id}/analytics`}
            className={`flex h-11 items-center rounded-[10px] bg-qp-ink px-[18px] text-[15px] font-semibold text-qp-bg [transition:opacity_.2s,transform_.12s] hover:opacity-90 active:scale-[.97] ${focusRing}`}
          >
            See results
          </Link>
          <button
            type="button"
            onClick={onCopy}
            className={`group/icon flex h-11 items-center gap-2 rounded-[10px] border border-qp-fieldline px-4 text-[15px] font-semibold [transition:background-color_.2s,border-color_.2s,transform_.12s] hover:border-qp-ink hover:bg-qp-track active:scale-[.97] ${
              copied ? "text-qp-accent-ink" : ""
            } ${focusRing}`}
          >
            {copied ? <CheckIcon /> : <LinkIcon />}
            {copied ? "Copied" : "Copy link"}
          </button>
          <button
            type="button"
            onClick={onClose}
            disabled={closing}
            className={`flex h-11 items-center rounded-[10px] border border-qp-fieldline px-4 text-[15px] font-semibold [transition:background-color_.2s,border-color_.2s,transform_.12s] enabled:hover:border-qp-ink enabled:hover:bg-qp-track enabled:active:scale-[.97] disabled:opacity-50 ${focusRing}`}
          >
            {closing ? "Closing…" : "Close poll"}
          </button>
        </div>
        {moreLive > 0 && (
          <p className="text-sm text-qp-muted">
            {pluralize(moreLive, "more live poll")} in the list below.
          </p>
        )}
      </div>

      <div className="flex min-w-0 flex-[1_1_320px] flex-col justify-center gap-3">
        {ranked && <p className="text-sm text-qp-muted">First choices so far; the winner is decided by instant runoff.</p>}
        <ol aria-label="Current standings" className="flex flex-col gap-3">
          {shown.map((o, i) => {
            const share = pct(o.count, total);
            const leading = i === 0 && o.count > 0;
            return (
              <li key={o.index} className="flex flex-col gap-1.5">
                <div className="flex items-baseline justify-between gap-3 text-[15px]">
                  <span className="min-w-0 truncate font-semibold">{o.text}</span>
                  <span className="whitespace-nowrap font-brand-mono text-sm tabular-nums text-qp-muted">
                    {o.count} · {share}%
                  </span>
                </div>
                <div className="h-2 overflow-hidden rounded-full bg-qp-track">
                  <motion.div
                    initial={{ scaleX: 0 }}
                    animate={{ scaleX: share / 100 }}
                    transition={{ duration: 0.6, ease: easeOut, delay: 0.15 + i * 0.05 }}
                    className={`h-full origin-left rounded-full ${leading ? "bg-qp-accent" : "bg-qp-bar"}`}
                  />
                </div>
              </li>
            );
          })}
        </ol>
        {hidden > 0 && <p className="text-sm text-qp-muted">+ {pluralize(hidden, "more option")}</p>}
      </div>
    </motion.section>
  );
}

function ListMessage({ title, children }: { title: string; children: ReactNode }) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, transition: { duration: 0.12 } }}
      transition={springy}
      className="flex flex-col items-center gap-1.5 py-14 text-center"
    >
      <span className="text-[17px] font-medium">{title}</span>
      {children}
    </motion.div>
  );
}

function SkeletonRows() {
  return (
    <div aria-hidden="true">
      {[0, 1, 2].map((i) => (
        <div key={i} className="flex items-center gap-6 border-b border-qp-line py-[22px]" style={{ opacity: 1 - i * 0.25 }}>
          <span className="h-[26px] w-24 flex-none animate-pulse rounded-full bg-qp-track" />
          <span className="flex flex-1 flex-col gap-2.5">
            <span className="h-4 w-3/5 animate-pulse rounded bg-qp-track" />
            <span className="h-3 w-40 animate-pulse rounded bg-qp-track" />
          </span>
          <span className="hidden h-8 w-40 animate-pulse rounded bg-qp-track sm:block" />
        </div>
      ))}
    </div>
  );
}

/* ----------------------------------- page ----------------------------------- */

interface PendingDelete {
  poll: PollDTO;
  index: number;
  timer: number;
}

export default function Dashboard() {
  const [polls, setPolls] = useState<PollDTO[]>([]);
  const [loadState, setLoadState] = useState<"loading" | "ready" | "error">("loading");
  const [filter, setFilter] = useState<FilterKey>("all");
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [closingId, setClosingId] = useState<string | null>(null);
  const [exporting, setExporting] = useState(false);
  const { toast, showToast, hideToast } = useQpToast();
  const pendingDelete = useRef<PendingDelete | null>(null);
  const copyTimer = useRef<number | undefined>(undefined);

  const loadPolls = useCallback(() => {
    setLoadState("loading");
    api
      .get<PollDTO[]>("/polls")
      .then((r) => {
        setPolls(r.data);
        setLoadState("ready");
      })
      .catch(() => setLoadState("error"));
  }, []);

  useEffect(loadPolls, [loadPolls]);

  // Leaving the page inside the undo window still goes through with the delete
  useEffect(
    () => () => {
      window.clearTimeout(copyTimer.current);
      const pending = pendingDelete.current;
      if (pending) {
        window.clearTimeout(pending.timer);
        api.delete(`/polls/${pending.poll._id}`).catch(() => {});
      }
    },
    [],
  );

  const restorePoll = (poll: PollDTO, index: number) =>
    setPolls((prev) =>
      prev.some((p) => p._id === poll._id) ? prev : [...prev.slice(0, index), poll, ...prev.slice(index)],
    );

  const commitDelete = (poll: PollDTO, index: number) =>
    api.delete(`/polls/${poll._id}`).catch((err) => {
      restorePoll(poll, index);
      showToast(errorMessage(err, "Couldn't delete that poll."));
    });

  // Sends a held-back delete right away, when a newer delete takes over the toast
  const flushDelete = () => {
    const pending = pendingDelete.current;
    if (!pending) return;
    window.clearTimeout(pending.timer);
    pendingDelete.current = null;
    commitDelete(pending.poll, pending.index);
  };

  const undoDelete = () => {
    const pending = pendingDelete.current;
    if (!pending) return;
    window.clearTimeout(pending.timer);
    pendingDelete.current = null;
    restorePoll(pending.poll, pending.index);
    hideToast();
  };

  const deletePoll = (poll: PollDTO) => {
    flushDelete();
    const index = polls.findIndex((p) => p._id === poll._id);
    setPolls((prev) => prev.filter((p) => p._id !== poll._id));
    const timer = window.setTimeout(() => {
      pendingDelete.current = null;
      commitDelete(poll, index);
    }, UNDO_MS);
    pendingDelete.current = { poll, index, timer };
    showToast("Poll deleted", { action: { label: "Undo", onClick: undoDelete }, duration: UNDO_MS, countdown: true });
  };

  const closePoll = async (poll: PollDTO) => {
    setClosingId(poll._id);
    try {
      await api.patch(`/polls/${poll._id}/close`);
      setPolls((prev) => prev.map((p) => (p._id === poll._id ? { ...p, isOpen: false } : p)));
      showToast("Poll closed");
    } catch (err) {
      showToast(errorMessage(err, "Couldn't close that poll."));
    } finally {
      setClosingId(null);
    }
  };

  const copyLink = async (poll: PollDTO, fromCard = false) => {
    try {
      await navigator.clipboard.writeText(`${window.location.origin}/poll/${poll._id}`);
    } catch {
      showToast("Couldn't copy the link.");
      return;
    }
    setCopiedId(poll._id);
    window.clearTimeout(copyTimer.current);
    copyTimer.current = window.setTimeout(() => setCopiedId(null), COPIED_MS);
    if (!fromCard) showToast("Link copied");
  };

  const exportCsv = async () => {
    setExporting(true);
    try {
      const { data } = await api.get("/polls/export/csv", { responseType: "blob" });
      const url = URL.createObjectURL(data);
      const a = document.createElement("a");
      a.href = url;
      a.download = `quickpoll-report-${new Date().toISOString().slice(0, 10)}.csv`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      showToast("CSV exported");
    } catch {
      showToast("Couldn't export the CSV.");
    } finally {
      setExporting(false);
    }
  };

  const loaded = loadState === "ready";
  const rows = polls.map((poll) => ({ poll, status: statusOf(poll) }));
  const totalVotes = polls.reduce((sum, p) => sum + (p.totalVotes ?? 0), 0);
  const activeFilter = FILTERS.find((f) => f.key === filter) ?? FILTERS[0];
  const visibleRows = rows.filter((r) => activeFilter.match(r.status));
  const liveRows = rows.filter((r) => r.status === "live");
  // Newest live poll gets the card; rows come newest first from the API
  const featured = loaded ? liveRows[0]?.poll : undefined;
  const summary = loaded
    ? [pluralize(polls.length, "poll"), `${pluralize(totalVotes, "vote")} in total`, liveRows.length ? `${liveRows.length} live right now` : "none live"].join(" · ")
    : "";

  let list: ReactNode;
  if (loadState === "loading") {
    list = <SkeletonRows />;
  } else if (loadState === "error") {
    list = (
      <ListMessage title="Couldn't load your polls">
        <span className="text-[15px] text-qp-muted">The server may be waking up.</span>
        <button
          type="button"
          onClick={loadPolls}
          className={`mt-3 h-10 rounded-[10px] border border-qp-fieldline px-4 text-[15px] font-semibold transition-colors hover:border-qp-ink hover:bg-qp-track ${focusRing}`}
        >
          Try again
        </button>
      </ListMessage>
    );
  } else {
    list = (
      <AnimatePresence>
        {visibleRows.map(({ poll, status }, i) => (
          <PollRow
            key={poll._id}
            poll={poll}
            status={status}
            index={i}
            closing={closingId === poll._id}
            onCopy={() => copyLink(poll)}
            onClose={() => closePoll(poll)}
            onDelete={() => deletePoll(poll)}
          />
        ))}
        {visibleRows.length === 0 &&
          (polls.length === 0 ? (
            <ListMessage key="no-polls" title="No polls yet">
              <span className="text-[15px] text-qp-muted">Create your first poll and share it with anyone.</span>
              <Link
                to="/create"
                className={`mt-3 flex h-10 items-center rounded-[10px] bg-qp-accent px-4 text-[15px] font-semibold text-qp-accent-fg [transition:filter_.2s] hover:brightness-110 ${focusRing}`}
              >
                Create a poll
              </Link>
            </ListMessage>
          ) : (
            <ListMessage key="no-matches" title="No polls here">
              <span className="text-[15px] text-qp-muted">Try another filter or create a new poll.</span>
            </ListMessage>
          ))}
      </AnimatePresence>
    );
  }

  return (
    <motion.div
      variants={staggerContainer}
      initial="hidden"
      animate="visible"
      className="pt-3 font-brand text-qp-ink md:pt-6 lg:pt-8"
    >
      <motion.div variants={fadeUp} className="flex flex-wrap items-end justify-between gap-6">
        <div className="flex flex-col gap-2.5">
          <h1 className="text-[36px] font-semibold leading-none tracking-[-0.035em] sm:text-[44px]">Dashboard</h1>
          <p className="min-h-6 text-base text-qp-muted">{summary}</p>
        </div>
        <button
          type="button"
          onClick={exportCsv}
          disabled={exporting || !loaded || polls.length === 0}
          className={`group/btn flex h-11 shrink-0 items-center gap-2 whitespace-nowrap rounded-[10px] border border-qp-fieldline px-[18px] text-[15px] font-semibold [transition:background-color_.2s,border-color_.2s,transform_.12s] enabled:hover:border-qp-ink enabled:hover:bg-qp-track enabled:active:scale-[.97] disabled:cursor-default disabled:opacity-40 ${focusRing}`}
        >
          <DownloadIcon />
          {exporting ? "Exporting…" : "Export CSV"}
        </button>
      </motion.div>

      {featured && (
        <LiveCard
          poll={featured}
          moreLive={liveRows.length - 1}
          copied={copiedId === featured._id}
          closing={closingId === featured._id}
          onCopy={() => copyLink(featured, true)}
          onClose={() => closePoll(featured)}
        />
      )}

      <motion.div variants={fadeUp} className="mt-12 flex flex-wrap items-center justify-between gap-4">
        <h2 className="text-2xl font-semibold tracking-[-0.02em]">Your polls</h2>
        <div role="group" aria-label="Filter polls" className="flex gap-1 rounded-[10px] bg-qp-panel p-1">
          {FILTERS.map((f) => {
            const selected = filter === f.key;
            return (
              <button
                key={f.key}
                type="button"
                aria-pressed={selected}
                onClick={() => setFilter(f.key)}
                className={`relative flex h-8 items-center gap-1.5 rounded-[7px] px-3.5 text-sm font-medium transition-colors ${
                  selected ? "text-qp-ink" : "text-qp-muted hover:text-qp-ink"
                } ${focusRing}`}
              >
                {selected && (
                  <motion.span
                    layoutId="poll-filter"
                    transition={{ type: "spring", stiffness: 420, damping: 34 }}
                    className="absolute inset-0 rounded-[7px] bg-qp-bg shadow-[0_1px_2px_rgba(0,0,0,.12)]"
                  />
                )}
                <span className="relative">{f.label}</span>
                {loaded && (
                  <span className="relative font-brand-mono text-xs opacity-70">
                    {rows.filter((r) => f.match(r.status)).length}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </motion.div>

      <motion.div variants={fadeUp} className="mt-4 flex flex-col border-t border-qp-line">
        {list}
      </motion.div>

      <span className="sr-only" role="status">
        {copiedId ? "Link copied" : ""}
      </span>
      <QpToast toast={toast} />
    </motion.div>
  );
}
