import { ChevronDown, type LucideIcon } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Button } from "./button";

export interface Action {
  label: string;
  hint?: string;
  icon: LucideIcon;
  onSelect: () => void;
}

/** One button that opens a short list of actions. Esc, a click outside or leaving with Tab closes it. */
export function ActionsButton({ label, icon: Icon, actions }: { label: string; icon: LucideIcon; actions: Action[] }) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const outside = (event: PointerEvent) => {
      if (!root.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", outside);
    return () => document.removeEventListener("pointerdown", outside);
  }, [open]);

  return (
    <div
      ref={root}
      className="relative"
      onKeyDown={(event) => {
        if (event.key !== "Escape" || !open) return;
        setOpen(false);
        root.current?.querySelector("button")?.focus();
      }}
      onBlur={(event) => {
        if (event.relatedTarget && !event.currentTarget.contains(event.relatedTarget)) setOpen(false);
      }}
    >
      <Button aria-expanded={open} onClick={() => setOpen(!open)}>
        <Icon /> {label} <ChevronDown />
      </Button>
      {open && (
        <ul className="absolute right-0 z-20 mt-1.5 w-72 max-w-[calc(100vw-2rem)] rounded-lg border border-line bg-surface p-1.5 shadow-pop">
          {actions.map((action) => (
            <li key={action.label}>
              <button
                type="button"
                className="flex w-full items-start gap-3 rounded-md px-3 py-2 text-left text-sm hover:bg-sunken"
                onClick={() => {
                  setOpen(false);
                  action.onSelect();
                }}
              >
                <action.icon className="mt-0.5 size-4 shrink-0 text-ink-soft" />
                <span>
                  <span className="block font-medium">{action.label}</span>
                  {action.hint && <span className="block text-xs text-ink-soft">{action.hint}</span>}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
