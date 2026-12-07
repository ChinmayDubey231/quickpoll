import { useId, useRef, useState, type KeyboardEvent } from "react";
import type { IrvResultDTO, IrvRoundDTO, OptionDTO } from "../types/api";

const plural = (n: number, one: string, many: string) => (n === 1 ? one : many);

const focusRing =
  "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-qp-accent focus-visible:ring-offset-2 focus-visible:ring-offset-qp-bg";

// "A", "A and B", "A, B and C"
const joinList = (items: string[]) =>
  items.length <= 1 ? (items[0] ?? "") : `${items.slice(0, -1).join(", ")} and ${items[items.length - 1]}`;

const tallyIn = (round: IrvRoundDTO | undefined, optionIndex: number) =>
  round?.tallies.find((t) => t.optionIndex === optionIndex)?.votes ?? null;

const roundTotal = (round: IrvRoundDTO) => round.tallies.reduce((sum, t) => sum + t.votes, 0);

interface RunoffResultProps {
  result: IrvResultDTO;
  options: OptionDTO[];
  // A runoff run on the votes so far (poll still open) rather than the final result
  live?: boolean;
  // The one-line verdict above the rounds; off where the page already states it
  showSummary?: boolean;
}

// Instant-runoff result for a ranked-choice poll: who wins and why, a
// round-by-round walkthrough written from the tallies, and every round in a table.
export default function RunoffResult({ result, options, live = false, showSummary = true }: RunoffResultProps) {
  const { rounds, winnerIndex } = result;
  const [step, setStep] = useState(0);
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const baseId = useId();

  if (rounds.length === 0) {
    return <p className="text-[15px] text-qp-muted">No ranked ballots yet.</p>;
  }

  const name = (i: number) => options[i]?.text ?? `Option ${i + 1}`;
  const last = rounds.length - 1;
  const current = Math.min(step, last);
  const round = rounds[current];
  const total = roundTotal(rounds[0]);
  const majority = Math.floor(total / 2) + 1;
  const wins = live ? "would win if the poll closed now" : "wins";

  // The round each option was knocked out in (absent = still in at the end)
  const outIn = new Map<number, number>();
  rounds.forEach((r) => r.eliminated !== null && outIn.set(r.eliminated, r.round));

  // Winner first, then everyone else by how long they lasted, then by their last count
  const lastCount = (i: number) => {
    for (let k = last; k >= 0; k -= 1) {
      const v = tallyIn(rounds[k], i);
      if (v !== null) return v;
    }
    return 0;
  };
  const order = rounds[0].tallies
    .map((t) => t.optionIndex)
    .sort((a, b) => (outIn.get(b) ?? Infinity) - (outIn.get(a) ?? Infinity) || lastCount(b) - lastCount(a) || a - b);

  /* ------------------------------- the verdict ------------------------------- */

  const final = rounds[last];
  const winnerVotes = winnerIndex !== null ? tallyIn(final, winnerIndex) ?? 0 : 0;
  const runnerUp = final.tallies.find((t) => t.optionIndex !== winnerIndex);
  const firstLeader = rounds[0].tallies[0];
  let headline = "";
  let detail = "";
  if (winnerIndex !== null) {
    const verb = live ? "leads" : "wins";
    if (last === 0) {
      headline = `${verb} outright with ${winnerVotes} of ${total} first choices.`;
    } else {
      headline = `${verb} after ${last} runoff ${plural(last, "round", "rounds")}${runnerUp ? `, ${winnerVotes} to ${runnerUp.votes}` : ""}.`;
      detail =
        firstLeader && firstLeader.optionIndex !== winnerIndex
          ? `${name(firstLeader.optionIndex)} led the first count with ${firstLeader.votes}, but as options dropped out, more of their ballots ranked ${name(winnerIndex)} higher.`
          : `${name(winnerIndex)} led from the first count and picked up ballots as other options dropped out.`;
    }
    if (live) detail = `${detail} These are the ballots so far; the result can change until the poll closes.`.trim();
  }

  /* ------------------------------ this round, told ------------------------------ */

  const title = last === 0 ? "First choices" : current === last ? "Final count" : current === 0 ? "Round 1, first choices" : `Round ${current + 1}`;
  let story: string;
  if (round.eliminated !== null) {
    const out = round.eliminated;
    const outVotes = tallyIn(round, out) ?? 0;
    const tiedWith = round.tallies.filter((t) => t.optionIndex !== out && t.votes === outVotes).map((t) => name(t.optionIndex));
    const why =
      tiedWith.length > 0
        ? `${name(out)} is tied for fewest with ${joinList(tiedWith)} on ${outVotes}, and goes out because it was listed later on the ballot`
        : `${name(out)} has the fewest (${outVotes}), so it is out`;
    const next = rounds[current + 1];
    const gains = (next?.tallies ?? [])
      .map((t) => ({ i: t.optionIndex, n: t.votes - (tallyIn(round, t.optionIndex) ?? 0) }))
      .filter((g) => g.n > 0)
      .sort((a, b) => b.n - a.n);
    let moves: string;
    if (outVotes === 0) moves = "it had no ballots, so nothing moves.";
    else if (gains.length === 1) moves = outVotes === 1 ? `its one ballot moves to ${name(gains[0].i)}.` : `all ${outVotes} of its ballots move to ${name(gains[0].i)}.`;
    else moves = `its ${outVotes} ballots move to each voter’s next choice: ${joinList(gains.map((g) => `${g.n} to ${name(g.i)}`))}.`;
    story = `${current === 0 ? "No option has more than half yet." : "Still no majority."} ${why}, and ${moves}`;
  } else if (winnerIndex !== null) {
    story =
      round.tallies.length === 1
        ? `Only ${name(winnerIndex)} is left, so it ${wins}.`
        : `${name(winnerIndex)} has ${winnerVotes} of ${total} ballots, more than half, so it ${wins}.`;
  } else {
    story = "No ballots to count yet.";
  }

  const roundMax = Math.max(0, ...round.tallies.map((t) => t.votes));
  const previous = current > 0 ? rounds[current - 1] : undefined;

  const tabLabel = (k: number) => (k === last && last > 0 ? "Final" : `Round ${k + 1}`);
  const go = (k: number, focus = false) => {
    const next = Math.max(0, Math.min(last, k));
    setStep(next);
    if (focus) tabRefs.current[next]?.focus();
  };
  const onTabKey = (e: KeyboardEvent<HTMLButtonElement>) => {
    const moves: Record<string, number> = { ArrowRight: current + 1, ArrowLeft: current - 1, Home: 0, End: last };
    if (!(e.key in moves)) return;
    e.preventDefault();
    go(moves[e.key], true);
  };

  return (
    <div className="flex flex-col gap-7">
      {showSummary && winnerIndex !== null && (
        <div className="flex flex-col gap-2 rounded-[18px] border border-[color-mix(in_srgb,var(--qp-accent)_30%,transparent)] bg-[color-mix(in_srgb,var(--qp-accent)_7%,var(--qp-bg))] px-6 py-5">
          <p className="text-[22px] font-semibold leading-snug tracking-[-0.02em] [overflow-wrap:anywhere] sm:text-[26px]">
            <span className="text-qp-accent-ink">{name(winnerIndex)}</span> {headline}
          </p>
          {detail && <p className="text-[15px] leading-normal text-qp-muted">{detail}</p>}
        </div>
      )}

      <div className="flex flex-col gap-4">
        {last > 0 && (
          <div className="flex flex-wrap items-center gap-2">
            <div role="tablist" aria-label="Runoff round" className="flex flex-wrap gap-1 rounded-xl border border-qp-line p-1">
              {rounds.map((r, k) => (
                <button
                  key={r.round}
                  ref={(el) => {
                    tabRefs.current[k] = el;
                  }}
                  type="button"
                  role="tab"
                  id={`${baseId}-tab-${k}`}
                  aria-selected={k === current}
                  aria-controls={`${baseId}-panel`}
                  tabIndex={k === current ? 0 : -1}
                  onClick={() => go(k)}
                  onKeyDown={onTabKey}
                  className={`h-[34px] rounded-lg px-3 text-sm font-semibold transition-colors ${
                    k === current ? "bg-qp-track text-qp-ink" : "text-qp-muted hover:text-qp-ink"
                  } ${focusRing}`}
                >
                  {tabLabel(k)}
                </button>
              ))}
            </div>
            <div className="ml-auto flex gap-2">
              <button
                type="button"
                onClick={() => go(current - 1)}
                disabled={current === 0}
                aria-label="Previous round"
                className={`grid h-[42px] w-[42px] place-items-center rounded-[10px] border border-qp-fieldline [transition:background-color_.15s,transform_.16s_cubic-bezier(.23,1,.32,1)] enabled:hover:bg-qp-track enabled:active:scale-[.96] disabled:cursor-default disabled:opacity-35 ${focusRing}`}
              >
                <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="M10 4l-4 4 4 4" />
                </svg>
              </button>
              <button
                type="button"
                onClick={() => go(current + 1)}
                disabled={current === last}
                className={`flex h-[42px] items-center gap-1.5 rounded-[10px] bg-qp-ink px-3.5 text-sm font-bold text-qp-bg [transition:opacity_.15s,transform_.16s_cubic-bezier(.23,1,.32,1)] enabled:active:scale-[.97] disabled:cursor-default disabled:opacity-35 ${focusRing}`}
              >
                Next round
                <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="M6 4l4 4-4 4" />
                </svg>
              </button>
            </div>
          </div>
        )}

        <div
          id={`${baseId}-panel`}
          role={last > 0 ? "tabpanel" : undefined}
          aria-labelledby={last > 0 ? `${baseId}-tab-${current}` : undefined}
          className="flex flex-col gap-4 rounded-2xl border border-qp-line bg-qp-panel px-4 py-5 sm:px-6"
        >
          <p aria-live="polite" className="text-[15px] leading-normal text-qp-muted sm:text-base">
            <strong className="font-semibold text-qp-ink">{title}.</strong> {story}
          </p>

          <div className="relative">
            <ol className="flex flex-col gap-2.5">
              {order.map((i) => {
                const votes = tallyIn(round, i);
                const out = votes === null;
                const lead = !out && votes === roundMax && roundMax > 0;
                const goingOut = round.eliminated === i;
                const before = tallyIn(previous, i);
                const gain = !out && before !== null ? votes - before : 0;
                const pct = out || total === 0 ? 0 : (votes / total) * 100;
                const note = out
                  ? `Out in round ${outIn.get(i)}`
                  : goingOut
                    ? "Fewest votes, out next"
                    : current === last && i === winnerIndex
                      ? live
                        ? "Leading"
                        : "Winner"
                      : "";
                const label = (
                  <>
                    <span className="flex min-w-0 flex-col items-start gap-1 py-2 sm:flex-row sm:items-center sm:gap-2.5">
                      <span className={`max-w-full truncate text-base font-semibold ${out ? "line-through" : ""}`}>{name(i)}</span>
                      {note && (
                        <span
                          className={`inline-flex h-6 flex-none items-center rounded-full px-2.5 text-xs font-semibold ${
                            goingOut
                              ? "bg-[color-mix(in_srgb,var(--qp-accent)_16%,transparent)] text-qp-accent-ink"
                              : out
                                ? "bg-qp-track text-qp-muted"
                                : "bg-qp-ink text-qp-bg"
                          }`}
                        >
                          {note}
                        </span>
                      )}
                    </span>
                    <span className="flex flex-none items-baseline gap-2.5 whitespace-nowrap tabular-nums">
                      {gain > 0 && <span className="text-[13px] font-bold">+{gain}</span>}
                      {!out && (
                        <span className="text-base">
                          {votes} {plural(votes, "vote", "votes")}
                        </span>
                      )}
                    </span>
                  </>
                );
                return (
                  <li
                    key={i}
                    className={`relative flex min-h-[58px] items-center overflow-hidden rounded-xl border bg-qp-card [transition:opacity_.3s] ${
                      goingOut ? "border-[color-mix(in_srgb,var(--qp-accent)_55%,transparent)]" : "border-qp-line"
                    } ${out ? "opacity-45" : ""}`}
                  >
                    {out && <span className="sr-only">(eliminated)</span>}
                    <span
                      aria-hidden="true"
                      className={`absolute inset-0 origin-left [transition:transform_.7s_cubic-bezier(.23,1,.32,1),background-color_.3s] motion-reduce:transition-none ${
                        lead ? "bg-qp-accent" : "bg-qp-bar"
                      }`}
                      style={{ transform: `scaleX(${(pct / 100).toFixed(4)})` }}
                    />
                    <span className="relative flex flex-1 items-center justify-between gap-3 px-4 text-qp-ink sm:px-[18px]">{label}</span>
                    {/* The same label in the bar's text colour, clipped to the bar, so it reads on solid orange */}
                    {lead && (
                      <span
                        aria-hidden="true"
                        className="absolute inset-0 flex items-center justify-between gap-3 px-4 text-qp-accent-fg [transition:clip-path_.7s_cubic-bezier(.23,1,.32,1)] motion-reduce:transition-none sm:px-[18px]"
                        style={{ clipPath: `inset(0 ${(100 - pct).toFixed(2)}% 0 0)` }}
                      >
                        {label}
                      </span>
                    )}
                  </li>
                );
              })}
            </ol>
            <span
              aria-hidden="true"
              className="pointer-events-none absolute -bottom-1.5 -top-1.5 left-1/2 border-l-2 border-dashed border-[color-mix(in_srgb,var(--qp-accent)_60%,transparent)]"
            />
          </div>

          <p className="flex items-center gap-2 text-[13px] text-qp-muted">
            <span aria-hidden="true" className="w-3.5 border-t-2 border-dashed border-[color-mix(in_srgb,var(--qp-accent)_60%,transparent)]" />
            {majority} {plural(majority, "vote", "votes")}, more than half of the {total} {plural(total, "ballot", "ballots")}, wins outright
          </p>
        </div>
      </div>

      {last > 0 && (
        <div className="flex flex-col gap-3">
          <h3 className="text-lg font-semibold tracking-[-0.01em]">Every round at a glance</h3>
          <div className="overflow-x-auto rounded-[14px] border border-qp-line">
            <table className="w-full min-w-[480px] border-collapse text-[15px] tabular-nums">
              <thead>
                <tr className="bg-qp-panel text-right text-qp-muted">
                  <th scope="col" className="px-4 py-3 text-left font-semibold">
                    Option
                  </th>
                  {rounds.map((r, k) => (
                    <th key={r.round} scope="col" className="px-4 py-3 font-semibold">
                      {tabLabel(k)}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="text-right">
                {order.map((i) => {
                  const won = i === winnerIndex;
                  return (
                    <tr key={i} className="border-t border-qp-line">
                      <th scope="row" className={`max-w-[220px] px-4 py-3 text-left font-semibold [overflow-wrap:anywhere] ${won ? "text-qp-accent-ink" : ""}`}>
                        {name(i)}
                      </th>
                      {rounds.map((r, k) => {
                        const v = tallyIn(r, i);
                        return (
                          <td
                            key={r.round}
                            className={`px-4 py-3 ${v === null ? "text-qp-muted" : won && k === last ? "font-bold text-qp-accent-ink" : ""}`}
                          >
                            {v === null ? "out" : v}
                          </td>
                        );
                      })}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
