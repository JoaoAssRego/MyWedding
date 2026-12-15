// Money in the browser follows the same rule as on the server: an integer of
// cents. A number like 0.1 + 0.2 never appears; text typed by a person is
// turned into cents by reading its digits, not by parseFloat.

const brl = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });

/** 1750000 -> "R$ 17.500,00". Cents are exact up to 2^53, far beyond any wedding. */
export function formatCents(cents: number): string {
  return brl.format(cents / 100);
}

const wholeBrl = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL", maximumFractionDigits: 0 });

/**
 * 1750000 -> "R$ 17.500", rounded to the real. Only for summaries read at a
 * glance (a chart label, a row of a ranking), where the exact amount is one
 * click away. Anything a person pays or checks against a bank uses formatCents.
 */
export function formatWholeReais(cents: number): string {
  return wholeBrl.format(cents / 100);
}

/** 1750000 -> "17.500,00", for inputs. */
export function centsToInput(cents: number | null | undefined): string {
  if (cents === null || cents === undefined) return "";
  const negative = cents < 0;
  const digits = String(Math.abs(cents)).padStart(3, "0");
  const whole = digits.slice(0, -2).replace(/\B(?=(\d{3})+(?!\d))/g, ".");
  return `${negative ? "-" : ""}${whole},${digits.slice(-2)}`;
}

/**
 * "1.234,56" -> 123456, "1234" -> 123400, "12,5" -> 1250, "" -> null.
 * The last "," or "." followed by one or two digits is the decimal separator;
 * every other separator is a thousands mark. Returns null for anything that
 * is not an amount.
 */
export function parseCents(text: string): number | null {
  const raw = text.trim();
  if (raw === "") return null;

  const negative = raw.startsWith("-");
  const digits = raw.replace(/[^\d.,]/g, "");
  if (!/\d/.test(digits)) return null;

  const match = /^(.*)[.,](\d{1,2})$/.exec(digits);
  const whole = (match ? match[1]! : digits).replace(/[.,]/g, "");
  const fraction = match ? match[2]!.padEnd(2, "0") : "00";
  const cents = Number(whole || "0") * 100 + Number(fraction);
  if (!Number.isSafeInteger(cents)) return null;

  return negative ? -cents : cents;
}

/** Share of `part` in `total` as a percentage clamped to 0-100, for progress bars. */
export function percentOf(part: number, total: number): number {
  if (total <= 0) return part > 0 ? 100 : 0;
  return Math.max(0, Math.min(100, (part / total) * 100));
}
