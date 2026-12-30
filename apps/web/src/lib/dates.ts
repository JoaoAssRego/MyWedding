// Dates from the API are calendar days ("2027-01-10"). They are formatted by
// reading the string, never through `new Date("2027-01-10")`: that is midnight
// UTC, which is still the 9th in Brazil.

const MONTHS = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];
const LONG_MONTHS = [
  "janeiro", "fevereiro", "março", "abril", "maio", "junho",
  "julho", "agosto", "setembro", "outubro", "novembro", "dezembro",
];

const WEEKDAYS = ["domingo", "segunda", "terça", "quarta", "quinta", "sexta", "sábado"];

function parts(iso: string): [number, number, number] {
  const [year, month, day] = iso.slice(0, 10).split("-").map(Number);
  return [year ?? 0, month ?? 1, day ?? 1];
}

/** "2027-01-10" -> "10/01/2027" */
export function formatDate(iso: string | null | undefined): string {
  if (!iso) return "—";
  const [year, month, day] = parts(iso);
  return `${String(day).padStart(2, "0")}/${String(month).padStart(2, "0")}/${year}`;
}

/** "2027-01-10" -> "10 jan" (adds the year when it is not the current one) */
export function formatShortDate(iso: string | null | undefined, today: string = todayISO()): string {
  if (!iso) return "—";
  const [year, month, day] = parts(iso);
  const label = `${day} ${MONTHS[month - 1]}`;
  return year === parts(today)[0] ? label : `${label} ${year}`;
}

/** "2027-02-01" -> "fev/27" */
export function formatMonth(iso: string): string {
  const [year, month] = parts(iso);
  return `${MONTHS[month - 1]}/${String(year).slice(-2)}`;
}

/** "2027-02-01" -> "fevereiro de 2027" */
export function formatLongMonth(iso: string): string {
  const [year, month] = parts(iso);
  return `${LONG_MONTHS[month - 1]} de ${year}`;
}

/** "2027-10-09" -> "9 de outubro de 2027" */
export function formatLongDate(iso: string | null | undefined): string {
  if (!iso) return "—";
  const [year, month, day] = parts(iso);
  return `${day} de ${LONG_MONTHS[month - 1]} de ${year}`;
}

/** An instant ("2027-01-10T15:04:05Z") in the reader's local time. */
export function formatDateTime(iso: string | null | undefined): string {
  if (!iso) return "—";
  return new Date(iso).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" });
}

/** Today as a calendar day in the reader's time zone. */
export function todayISO(now: Date = new Date()): string {
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

/** "2027-01-10" -> "2027-01", the month as the API takes it. */
export function monthKey(iso: string): string {
  return iso.slice(0, 7);
}

/** "2027-01" + 1 -> "2027-02"; "2027-01" - 1 -> "2026-12". */
export function addMonths(month: string, count: number): string {
  const [year, monthNumber] = parts(`${month}-01`);
  const index = year * 12 + (monthNumber - 1) + count;
  return `${Math.floor(index / 12)}-${String((index % 12) + 1).padStart(2, "0")}`;
}

/** The last day of a month: "2027-02" -> "2027-02-28". */
export function lastDayOfMonth(month: string): string {
  const [year, monthNumber] = parts(`${month}-01`);
  // Day 0 of the next month is the last day of this one; UTC keeps it a calendar computation.
  const day = new Date(Date.UTC(year, monthNumber, 0)).getUTCDate();
  return `${month}-${String(day).padStart(2, "0")}`;
}

/** "2027-01-31" + 1 -> "2027-02-01". */
export function addDays(iso: string, count: number): string {
  const [year, month, day] = parts(iso);
  // UTC keeps it a calendar computation: no day of 23 or 25 hours.
  return new Date(Date.UTC(year, month - 1, day + count)).toISOString().slice(0, 10);
}

/** 0 for Sunday, 6 for Saturday. */
export function weekday(iso: string): number {
  const [year, month, day] = parts(iso);
  return new Date(Date.UTC(year, month - 1, day)).getUTCDay();
}

/** "2026-12-15" -> "terça, 15 de dezembro" */
export function formatDayTitle(iso: string): string {
  const [, month, day] = parts(iso);
  return `${WEEKDAYS[weekday(iso)]}, ${day} de ${LONG_MONTHS[month - 1]}`;
}

/** Whether the text is a real calendar day written as "2027-01-10". */
export function isCalendarDay(text: string): boolean {
  return /^\d{4}-\d{2}-\d{2}$/.test(text) && !Number.isNaN(Date.parse(`${text}T00:00:00Z`)) && addDays(text, 0) === text;
}

/** Whole days from `from` to `to`; negative when `to` is in the past. */
export function daysBetween(from: string, to: string): number {
  const [fy, fm, fd] = parts(from);
  const [ty, tm, td] = parts(to);
  return Math.round((Date.UTC(ty, tm - 1, td) - Date.UTC(fy, fm - 1, fd)) / 86_400_000);
}
