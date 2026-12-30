// The shapes the API answers with (apps/api/app/serializers/serialize.rb).
// Amounts are integers of cents; dates are "YYYY-MM-DD"; instants are ISO 8601.

export type Role = "owner" | "member";

export interface User {
  id: number;
  name: string;
  email: string;
}

export interface Wedding {
  id: number;
  name: string;
  slug: string;
  wedding_date: string | null;
  days_until_wedding: number | null;
  alert_days_ahead: number;
  manual_cdi_annual_bps: number | null;
  public_enabled: boolean;
  public_headline: string | null;
  public_message: string | null;
  venue_name: string | null;
  venue_address: string | null;
  ceremony_at: string | null;
  /** Income besides the salaries (rent, freelance work); only the owners change it. */
  other_income_cents: number | null;
  /** The salaries of the owners plus the other income; null until anyone says. */
  monthly_income_cents: number | null;
}

export interface SessionData {
  user: User;
  wedding: Wedding | null;
  role: Role | null;
  memberships: { wedding_id: number; wedding_name: string; role: Role }[];
}

export interface Member {
  id: number;
  role: Role;
  notify_due_digest: boolean;
  user: User;
  /** Net monthly salary. Sent only to the owners; only an owner has one. */
  monthly_salary_cents?: number | null;
}

export interface Invitation {
  id: number;
  email: string;
  role: Role;
  expires_at: string;
  invited_by: string;
  created_at: string;
  /** Only in the answer to POST /invitations. */
  accept_path?: string;
}

export interface InvitationPreview {
  wedding_name: string;
  email: string;
  invited_by: string;
  account_exists: boolean;
}

export interface Category {
  id: number;
  name: string;
}

export interface BudgetLine {
  id: number;
  category_id: number;
  description: string;
  planned_cents: number;
}

export interface Vendor {
  id: number;
  name: string;
  category_id: number | null;
  category_name: string | null;
  contact_name: string | null;
  phone: string | null;
  email: string | null;
  document: string | null;
  notes: string | null;
  /** What the vendor asked, before a contract. Never part of what is committed. */
  quoted_cents: number | null;
}

export type InstallmentStatus = "pending" | "partial" | "paid" | "overdue";

export interface Installment {
  id: number;
  contract_id: number;
  number: number;
  amount_cents: number;
  paid_cents: number;
  remaining_cents: number;
  due_on: string;
  status: InstallmentStatus;
  contract?: { id: number; description: string; vendor_id: number; vendor_name: string };
}

export interface Contract {
  id: number;
  vendor_id: number;
  vendor_name: string;
  category_id: number;
  category_name: string;
  description: string;
  total_cents: number;
  paid_cents: number;
  outstanding_cents: number;
  signed_on: string | null;
  notes: string | null;
  next_due_on: string | null;
  installments: Installment[];
}

export type PaymentMethod = "pix" | "boleto" | "card" | "transfer" | "cash" | "other";

export interface Allocation {
  id: number;
  installment_id: number;
  amount_cents: number;
  installment_number: number;
  installment_due_on: string;
  contract_id: number;
  contract_description: string;
  vendor_name: string;
}

export interface Payment {
  id: number;
  account_id: number;
  account_name: string;
  vendor_id: number | null;
  vendor_name: string | null;
  category_id: number | null;
  category_name: string | null;
  paid_on: string;
  amount_cents: number;
  payment_method: PaymentMethod;
  description: string | null;
  notes: string | null;
  allocated_cents: number;
  unallocated_cents: number;
  reconciled: boolean;
  allocations: Allocation[];
}

export type AccountKind = "checking" | "savings" | "brokerage" | "cash";
export type YieldKind = "none" | "cdi_percent" | "fixed_annual";

export interface Account {
  id: number;
  name: string;
  kind: AccountKind;
  institution: string | null;
  archived: boolean;
  /** The cash in the account: last checked balance plus movements since then; counted from zero when there is none. */
  balance_cents: number | null;
  /** Date of the checked balance the figure starts from; null means none was informed yet. */
  snapshot_on: string | null;
  /** What the account's active investments hold. Never part of balance_cents. */
  invested_cents: number;
}

export type InvestmentKind = "cdb" | "lci_lca" | "treasury" | "fund" | "savings" | "stocks" | "other";

/** Money put to work inside an account. */
export interface Investment {
  id: number;
  account_id: number;
  account_name: string;
  name: string;
  kind: InvestmentKind;
  yield_kind: YieldKind;
  /** Basis points: 10000 = 100% of the CDI, or 100% a year for a fixed rate. */
  yield_rate_bps: number;
  monthly_contribution_cents: number;
  archived: boolean;
  /** Deposits minus withdrawals plus yield. */
  balance_cents: number;
  /** The part of the balance that is yield (negative when it lost value). */
  earned_cents: number;
  /** The last day the value was read at the bank; null when it never was. */
  valued_on: string | null;
}

export type InvestmentEntryKind = "deposit" | "withdrawal" | "yield";

export interface InvestmentEntry {
  id: number;
  investment_id: number;
  kind: InvestmentEntryKind;
  amount_cents: number;
  /** The effect on the balance: negative for a withdrawal or a loss. */
  signed_cents: number;
  occurred_on: string;
  description: string | null;
  /** Whether the money came from, or went back to, the account's cash. */
  through_account: boolean;
}

export type EntryKind = "deposit" | "withdrawal";

export interface AccountEntry {
  id: number;
  account_id: number;
  kind: EntryKind;
  amount_cents: number;
  occurred_on: string;
  description: string | null;
  reconciled: boolean;
  /** Set when the entry is the cash side of something else, which is where it is changed. */
  origin: "investment" | "bill" | null;
}

export interface BalanceSnapshot {
  id: number;
  account_id: number;
  observed_on: string;
  balance_cents: number;
  note: string | null;
}

export interface Attachment {
  id: number;
  contract_id: number | null;
  payment_id: number | null;
  filename: string;
  content_type: string;
  byte_size: number;
  status: "pending" | "uploaded";
  created_at: string;
}

export interface AttachmentUpload extends Attachment {
  upload: { url: string; method: string; headers: Record<string, string> };
}

export interface AuditEvent {
  id: number;
  action: string;
  auditable_type: string;
  auditable_id: number;
  summary: string | null;
  changeset: Record<string, unknown> | null;
  user_name: string | null;
  created_at: string;
}

export interface StatementImport {
  id: number;
  account_id: number;
  account_name: string;
  filename: string;
  file_format: "ofx" | "csv";
  period_start: string | null;
  period_end: string | null;
  ledger_balance_cents: number | null;
  ledger_balance_on: string | null;
  lines_count: number;
  duplicates_count: number;
  pending_count: number | null;
  created_at: string;
  snapshot_created?: boolean;
  matched_count?: number;
}

export type StatementLineState = "pending" | "matched" | "ignored";

export interface StatementLine {
  id: number;
  statement_import_id: number;
  account_id: number;
  posted_on: string;
  /** Signed: negative is money leaving the account. */
  amount_cents: number;
  description: string | null;
  state: StatementLineState;
  payment_id: number | null;
  account_entry_id: number | null;
  suggestions?: {
    payments: { id: number; paid_on: string; amount_cents: number; description: string | null; vendor_name: string | null }[];
    account_entries: { id: number; occurred_on: string; amount_cents: number; kind: EntryKind; description: string | null }[];
  };
}

export type RsvpStatus = "pending" | "confirmed" | "declined";

export interface Guest {
  id: number;
  name: string;
  email: string | null;
  phone: string | null;
  group_name: string | null;
  party_size: number;
  rsvp_status: RsvpStatus;
  confirmed_count: number | null;
  invite_code: string;
  message: string | null;
  notes: string | null;
  responded_at: string | null;
}

export interface PublicWedding {
  name: string;
  slug: string;
  wedding_date: string | null;
  headline: string | null;
  message: string | null;
  venue_name: string | null;
  venue_address: string | null;
  ceremony_at: string | null;
}

export interface PublicGuest {
  name: string;
  party_size: number;
  rsvp_status: RsvpStatus;
  confirmed_count: number | null;
  message: string | null;
}

export interface BudgetRow {
  category_id: number | null;
  name: string;
  planned_cents: number;
  contracted_cents: number;
  contracts_count: number;
  paid_cents: number;
  direct_cents: number;
  outstanding_cents: number;
  committed_cents: number;
  /** Negative means over budget. */
  variance_cents: number;
}

export interface BudgetReport {
  categories: BudgetRow[];
  totals: Omit<BudgetRow, "category_id" | "name" | "contracts_count">;
}

export interface CdiInfo {
  source: "bcb" | "manual" | "stale" | "none";
  as_of: string | null;
  daily_rate_percent: number;
  annual_rate_percent: number;
}

export interface CashFlowMonth {
  month: string;
  opening_cents: number;
  contributions_cents: number;
  yield_cents: number;
  due_cents: number;
  closing_cents: number;
}

export interface CashFlow {
  opening_balance_cents: number;
  covered: boolean;
  first_shortfall_month: string | null;
  lowest_balance_cents: number;
  final_balance_cents: number;
  total_due_cents: number;
  total_contributions_cents: number;
  total_yield_cents: number;
  cdi: CdiInfo;
  months: CashFlowMonth[];
}

export interface Dashboard {
  today: string;
  wedding_date: string | null;
  days_until_wedding: number | null;
  budget: BudgetReport;
  cash_flow: CashFlow;
  alerts: Installment[];
  overdue_count: number;
  overdue_cents: number;
  guests: {
    invitations: number;
    invited_people: number;
    confirmed_people: number;
    pending: number;
    confirmed: number;
    declined: number;
  };
  pending_statement_lines: number;
  /** The current month at a glance; the monthly page has the rest. */
  month: MonthlyTotals & { month: string; income_cents: number | null };
}

export type BillCategory =
  | "housing"
  | "utilities"
  | "food"
  | "transport"
  | "health"
  | "education"
  | "subscriptions"
  | "card"
  | "debt"
  | "leisure"
  | "personal"
  | "other";

export type BillRecurrence = "once" | "monthly" | "yearly";

/** An expense outside the wedding. A rule: the months it falls due are computed by the API. */
export interface Bill {
  id: number;
  description: string;
  category: BillCategory;
  /** What one occurrence is expected to cost. */
  amount_cents: number;
  recurrence: BillRecurrence;
  first_due_on: string;
  ends_on: string | null;
  notes: string | null;
}

export type BillStatus = "paid" | "pending" | "overdue" | "skipped";

/** One bill in one month. */
export interface BillItem {
  bill_id: number;
  description: string;
  category: BillCategory;
  recurrence: BillRecurrence;
  month: string;
  due_on: string;
  /** The bill's usual amount. */
  expected_cents: number;
  /** This month's amount: what was paid, or what is expected. */
  amount_cents: number;
  paid_on: string | null;
  status: BillStatus;
  account_id: number | null;
  account_name: string | null;
}

export interface MonthlyTotals {
  bills_cents: number;
  wedding_cents: number;
  expected_cents: number;
  paid_cents: number;
  remaining_cents: number;
  /** Income minus what is expected to leave; null without an income. */
  leftover_cents: number | null;
}

export interface MonthlyOutlookMonth {
  month: string;
  bills_cents: number;
  wedding_cents: number;
  total_cents: number;
}

export interface MonthlyReport {
  month: string;
  today: string;
  income_cents: number | null;
  totals: MonthlyTotals;
  /** Largest first; "wedding" is its payments plus what is still open. */
  categories: { category: BillCategory | "wedding"; expected_cents: number; paid_cents: number }[];
  /** What is past its due date and still open, by due day, whatever the month on screen. */
  overdue: { due_on: string; names: string[]; cents: number }[];
  /** Bank lines waiting for a decision, in every month. */
  pending_lines: { count: number; first_on: string | null };
  /** Twelve months from the current one. */
  outlook: MonthlyOutlookMonth[];
  /** Paid in the month, or due in it and not paid. */
  bills: BillItem[];
  /** Due in the month with something still to pay; they count for remaining_cents. */
  installments: Installment[];
  /** Made in the month, whatever they settle. */
  payments: Payment[];
  /** Pending, without suggestions: the day asks for those. */
  statement_lines: StatementLine[];
}
