// Dates from the API are calendar days ("2027-01-10"). They are formatted by
// reading the string, never through `new Date("2027-01-10")`: that is midnight
// UTC, which is still the 9th in Brazil.

const MONTHS = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];
const LONG_MONTHS = [
  "janeiro", "fevereiro", "março", "abril", "maio", "junho",
  "julho", "agosto", "setembro", "outubro", "novembro", "dezembro",
];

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

/** Whole days from `from` to `to`; negative when `to` is in the past. */
export function daysBetween(from: string, to: string): number {
  const [fy, fm, fd] = parts(from);
  const [ty, tm, td] = parts(to);
  return Math.round((Date.UTC(ty, tm - 1, td) - Date.UTC(fy, fm - 1, fd)) / 86_400_000);
}
