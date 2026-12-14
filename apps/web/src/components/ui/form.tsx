import { useState } from "react";
import type { InputHTMLAttributes, ReactNode, SelectHTMLAttributes, TextareaHTMLAttributes } from "react";
import { ApiError } from "@/lib/api";
import { cn } from "@/lib/cn";
import { centsToInput, parseCents } from "@/lib/money";

const control =
  "w-full rounded-md border border-line-strong bg-surface px-3 text-[15px] text-ink placeholder:text-muted " +
  "transition-colors hover:border-muted disabled:cursor-not-allowed disabled:bg-sunken disabled:opacity-70 " +
  "aria-[invalid=true]:border-danger";

export function Input({ className, ...props }: InputHTMLAttributes<HTMLInputElement>) {
  return <input className={cn(control, "h-10", className)} {...props} />;
}

export function Textarea({ className, ...props }: TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return <textarea className={cn(control, "min-h-20 py-2", className)} {...props} />;
}

export function Select({ className, children, ...props }: SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <select className={cn(control, "h-10 pr-8", className)} {...props}>
      {children}
    </select>
  );
}

interface MoneyInputProps extends Omit<InputHTMLAttributes<HTMLInputElement>, "value" | "onChange" | "type"> {
  /** The text being typed; the parent turns it into cents with parseCents. */
  value: string;
  onChange: (value: string) => void;
}

/** A text field for an amount in reais. Rewrites what was typed as "1.234,56" on blur. */
export function MoneyInput({ value, onChange, className, onBlur, ...props }: MoneyInputProps) {
  return (
    <div className="relative">
      <span className="pointer-events-none absolute inset-y-0 left-3 flex items-center text-sm text-muted">R$</span>
      <input
        className={cn(control, "tabular h-10 pl-9 text-right", className)}
        inputMode="decimal"
        autoComplete="off"
        placeholder="0,00"
        value={value}
        onChange={(event) => onChange(event.target.value)}
        onBlur={(event) => {
          const cents = parseCents(value);
          if (cents !== null) onChange(centsToInput(cents));
          onBlur?.(event);
        }}
        {...props}
      />
    </div>
  );
}

/** State for a MoneyInput: the text, and the cents it means (null while invalid). */
export function useMoneyField(initialCents?: number | null) {
  const [text, setText] = useState(() => centsToInput(initialCents));
  return { text, setText, cents: parseCents(text) } as const;
}

interface FieldProps {
  label: string;
  hint?: ReactNode;
  error?: string;
  optional?: boolean;
  className?: string;
  children: ReactNode;
}

/** Label, control, hint and error. The label wraps the control, so no ids are needed. */
export function Field({ label, hint, error, optional, className, children }: FieldProps) {
  return (
    <label className={cn("block", className)}>
      <span className="mb-1.5 flex items-baseline gap-2 text-sm font-medium text-ink-soft">
        {label}
        {optional && <span className="text-xs font-normal text-muted">opcional</span>}
      </span>
      {children}
      {hint && !error && <span className="mt-1 block text-xs text-muted">{hint}</span>}
      {error && (
        <span role="alert" className="mt-1 block text-xs text-danger">
          {error}
        </span>
      )}
    </label>
  );
}

export function Checkbox({
  label,
  hint,
  className,
  ...props
}: InputHTMLAttributes<HTMLInputElement> & { label: string; hint?: string }) {
  return (
    <label className={cn("flex cursor-pointer items-start gap-3", className)}>
      <input type="checkbox" className="mt-0.5 size-4 shrink-0 accent-accent" {...props} />
      <span>
        <span className="block text-sm font-medium text-ink">{label}</span>
        {hint && <span className="block text-xs text-muted">{hint}</span>}
      </span>
    </label>
  );
}

/** The message of a failed mutation, shown above a form's buttons. */
export function FormError({ error, className }: { error: unknown; className?: string }) {
  if (!error) return null;
  const message = error instanceof ApiError ? error.message : "Algo deu errado. Tente de novo em instantes.";
  return (
    <p role="alert" className={cn("rounded-md bg-danger-soft px-3 py-2 text-sm text-danger", className)}>
      {message}
    </p>
  );
}
