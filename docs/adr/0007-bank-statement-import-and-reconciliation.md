# 7. Import bank statements from files and reconcile by hand, with suggestions

- **Status:** accepted
- **Date:** 2026-12-12

## Context

What the couple recorded and what the bank says can differ: a forgotten payment, a typo in an
amount. Open Finance integrations are expensive and out of reach for a personal project.
Every Brazilian bank exports OFX or CSV.

## Decision

- Statements are **uploaded as files** (OFX or CSV, up to 5 MB). Parsing is pure code in
  `app/domain/statements/`, tested without a database; `Statements::Import` writes the rows.
- Each line gets a **fingerprint**, unique per account: the bank's transaction id when the file has
  one, otherwise date, amount, description and position among identical lines.
  Importing an overlapping period skips the lines already known.
- Files in Windows-1252, which banks still produce, are detected and converted.
- When the OFX carries a ledger balance, it is recorded as a checked balance of the account.
- **Reconciliation links** a statement line to a payment or to an account entry. The system
  suggests candidates (same account, same amount, within three days) and can match the
  unambiguous ones automatically; everything else is a person's decision. A line can also
  create the missing payment or entry, or be ignored.

## Consequences

- No bank credentials are ever handled.
- CSV has no standard: the parser recognises common column names and date and number formats,
  and reports clearly when it cannot. New bank layouts may need new aliases.
- Reconciliation does not change amounts. A difference between the bank and the app is shown,
  not silently fixed.
