# frozen_string_literal: true

module Statements
  # One movement read from a bank statement. amount_cents is signed: negative
  # left the account, positive entered it.
  Line = Data.define(:posted_on, :amount_cents, :description, :external_id)
end
