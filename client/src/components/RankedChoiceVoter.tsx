import { useLayoutEffect, useRef, useState } from "react";
import {
  DndContext,
  closestCenter,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
  type DragEndEvent,
} from "@dnd-kit/core";
import {
  SortableContext,
  sortableKeyboardCoordinates,
  verticalListSortingStrategy,
  arrayMove,
  useSortable,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import type { OptionDTO } from "../types/api";

const focusRing =
  "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-qp-accent focus-visible:ring-offset-2 focus-visible:ring-offset-qp-bg";

// The line under an option's name, by its place in the ranking
const rankHint = (position: number, count: number) => {
  if (position === 0) return "Your first choice";
  if (position === 1) return "Counts if your first choice drops out";
  if (position === count - 1) return "Your last choice";
  return "";
};

function Chevron({ up }: { up?: boolean }) {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={up ? "M4 10l4-4 4 4" : "M4 6l4 4 4-4"} />
    </svg>
  );
}

interface SortableOptionProps {
  id: string;
  position: number;
  count: number;
  text: string;
  onMove: (delta: -1 | 1) => void;
}

function SortableOption({ id, position, count, text, onMove }: SortableOptionProps) {
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } = useSortable({ id });
  const first = position === 0;
  const hint = rankHint(position, count);
  const upRef = useRef<HTMLButtonElement>(null);
  const downRef = useRef<HTMLButtonElement>(null);

  // A row moved to the top or bottom disables the button that moved it, which
  // would drop keyboard focus; hand it to the other arrow instead
  useLayoutEffect(() => {
    const active = document.activeElement;
    if (position === 0 && active === upRef.current) downRef.current?.focus();
    else if (position === count - 1 && active === downRef.current) upRef.current?.focus();
  }, [position, count]);

  return (
    <li
      ref={setNodeRef}
      style={{ transform: CSS.Transform.toString(transform), transition }}
      className={`relative flex min-h-[66px] items-center gap-3 rounded-[14px] border py-2 pl-1.5 pr-2.5 [transition:border-color_.2s,background-color_.2s,box-shadow_.2s] ${
        isDragging
          ? "z-10 border-qp-accent bg-qp-card shadow-[0_14px_36px_-14px_rgba(0,0,0,.5)]"
          : first
            ? "border-qp-accent bg-[color-mix(in_srgb,var(--qp-accent)_8%,var(--qp-bg))] shadow-[0_0_0_.5px_var(--qp-accent)]"
            : "border-qp-line bg-qp-card"
      }`}
    >
      <button
        type="button"
        ref={setActivatorNodeRef}
        {...attributes}
        {...listeners}
        aria-label={`Drag ${text}, ranked ${position + 1} of ${count}`}
        className={`grid h-11 w-8 flex-none cursor-grab touch-none place-items-center rounded-lg text-qp-muted transition-colors hover:text-qp-ink active:cursor-grabbing ${focusRing}`}
      >
        <svg width="12" height="18" viewBox="0 0 12 18" fill="currentColor" aria-hidden="true">
          <circle cx="3" cy="3" r="1.5" />
          <circle cx="9" cy="3" r="1.5" />
          <circle cx="3" cy="9" r="1.5" />
          <circle cx="9" cy="9" r="1.5" />
          <circle cx="3" cy="15" r="1.5" />
          <circle cx="9" cy="15" r="1.5" />
        </svg>
      </button>

      <span
        aria-hidden="true"
        className={`grid h-[34px] w-[34px] flex-none place-items-center rounded-[10px] text-base font-bold tabular-nums [transition:background-color_.2s,color_.2s] ${
          first ? "bg-qp-accent text-qp-accent-fg" : "bg-qp-track text-qp-ink"
        }`}
      >
        {position + 1}
      </span>

      <span className="flex min-w-0 flex-1 flex-col gap-0.5 py-1">
        <span className="text-[17px] font-semibold leading-snug [overflow-wrap:anywhere]">{text}</span>
        {hint && <span className="text-[13px] text-qp-muted">{hint}</span>}
      </span>

      <span className="flex flex-none gap-1">
        <button
          type="button"
          ref={upRef}
          onClick={() => onMove(-1)}
          disabled={position === 0}
          aria-label={`Move ${text} up`}
          className={`grid h-10 w-10 place-items-center rounded-[10px] border border-qp-line text-qp-ink [transition:background-color_.15s,transform_.16s_cubic-bezier(.23,1,.32,1)] enabled:hover:bg-qp-track enabled:active:scale-[.94] disabled:cursor-default disabled:opacity-30 ${focusRing}`}
        >
          <Chevron up />
        </button>
        <button
          type="button"
          ref={downRef}
          onClick={() => onMove(1)}
          disabled={position === count - 1}
          aria-label={`Move ${text} down`}
          className={`grid h-10 w-10 place-items-center rounded-[10px] border border-qp-line text-qp-ink [transition:background-color_.15s,transform_.16s_cubic-bezier(.23,1,.32,1)] enabled:hover:bg-qp-track enabled:active:scale-[.94] disabled:cursor-default disabled:opacity-30 ${focusRing}`}
        >
          <Chevron />
        </button>
      </span>
    </li>
  );
}

interface RankedChoiceVoterProps {
  options: OptionDTO[];
  order: number[];
  onChange: (order: number[]) => void;
}

// Full-permutation ranked-choice ballot. Reorder by dragging a row's handle,
// by the handle with Space then the arrow keys, or with the up/down buttons.
export default function RankedChoiceVoter({ options, order, onChange }: RankedChoiceVoterProps) {
  const [announcement, setAnnouncement] = useState("");
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates })
  );

  const nameOf = (optionIndex: number) => options[optionIndex]?.text ?? "";

  const moveTo = (from: number, to: number) => {
    if (to < 0 || to >= order.length || from === to) return;
    onChange(arrayMove(order, from, to));
    setAnnouncement(`${nameOf(order[from])} moved to ${to + 1} of ${order.length}.`);
  };

  const handleDragEnd = ({ active, over }: DragEndEvent) => {
    if (!over || active.id === over.id) return;
    moveTo(
      order.findIndex((i) => String(i) === active.id),
      order.findIndex((i) => String(i) === over.id)
    );
  };

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-start gap-3 rounded-[14px] border border-[color-mix(in_srgb,var(--qp-accent)_28%,transparent)] bg-[color-mix(in_srgb,var(--qp-accent)_7%,var(--qp-bg))] px-4 py-3.5">
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="var(--qp-accent)" strokeWidth="2" strokeLinecap="round" aria-hidden="true" className="mt-0.5 flex-none">
          <circle cx="12" cy="12" r="9" />
          <path d="M12 11v5M12 8h.01" />
        </svg>
        <p className="text-[15px] leading-normal text-qp-muted">
          Put them in order, <strong className="font-semibold text-qp-ink">1 is your favourite</strong>. Drag a row, or use its arrows. If your
          top pick drops out, your vote moves to your next choice, so the whole order counts.
        </p>
      </div>

      <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={handleDragEnd}>
        <SortableContext items={order.map(String)} strategy={verticalListSortingStrategy}>
          <ol aria-label="Your ranking" className="flex flex-col gap-2">
            {order.map((optionIndex, position) => (
              <SortableOption
                key={optionIndex}
                id={String(optionIndex)}
                position={position}
                count={order.length}
                text={nameOf(optionIndex)}
                onMove={(delta) => moveTo(position, position + delta)}
              />
            ))}
          </ol>
        </SortableContext>
      </DndContext>

      <p aria-live="polite" className="sr-only">
        {announcement}
      </p>
    </div>
  );
}
