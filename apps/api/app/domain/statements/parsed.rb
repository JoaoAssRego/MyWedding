# frozen_string_literal: true

module Statements
  # What a parser returns: the lines plus whatever the file says about itself.
  Parsed = Data.define(:lines, :ledger_balance_cents, :ledger_balance_on)
end
