import type { AccountKind, EntryKind, PaymentMethod, Role, RsvpStatus, YieldKind } from "./types";

// The API speaks in English identifiers; these are the words people read.

export const PAYMENT_METHODS: Record<PaymentMethod, string> = {
  pix: "Pix",
  boleto: "Boleto",
  card: "Cartão",
  transfer: "Transferência",
  cash: "Dinheiro",
  other: "Outro",
};

export const ACCOUNT_KINDS: Record<AccountKind, string> = {
  checking: "Conta corrente",
  savings: "Poupança",
  investment: "Investimento",
  cash: "Dinheiro em espécie",
};

export const YIELD_KINDS: Record<YieldKind, string> = {
  none: "Não rende",
  cdi_percent: "% do CDI",
  fixed_annual: "Taxa fixa ao ano",
};

export const ENTRY_KINDS: Record<EntryKind, string> = {
  deposit: "Depósito",
  withdrawal: "Retirada",
};

export const ROLES: Record<Role, string> = {
  owner: "Administra",
  member: "Participa",
};

export const RSVP_STATUSES: Record<RsvpStatus, string> = {
  pending: "Sem resposta",
  confirmed: "Confirmado",
  declined: "Não vai",
};

/** 11000 bps of the CDI -> "110% do CDI"; 1250 bps fixed -> "12,5% a.a." */
export function yieldLabel(kind: YieldKind, bps: number): string {
  const percent = (bps / 100).toLocaleString("pt-BR", { maximumFractionDigits: 2 });
  if (kind === "cdi_percent") return `${percent}% do CDI`;
  if (kind === "fixed_annual") return `${percent}% a.a.`;
  return "Não rende";
}

export function formatPercent(value: number, digits = 2): string {
  return `${value.toLocaleString("pt-BR", { minimumFractionDigits: digits, maximumFractionDigits: digits })}%`;
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1).replace(".", ",")} MB`;
}
