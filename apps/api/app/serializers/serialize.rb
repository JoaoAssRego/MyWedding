# Turns records into the hashes the API answers with. One place decides what
# leaves the server: a column that is not listed here is never exposed.
#
# Amounts are always integers of cents (`*_cents`); dates are ISO 8601.
module Serialize
  module_function

  def user(user)
    { id: user.id, name: user.name, email: user.email }
  end

  def wedding(wedding)
    {
      id: wedding.id, name: wedding.name, slug: wedding.slug, wedding_date: wedding.wedding_date,
      days_until_wedding: wedding.days_until, alert_days_ahead: wedding.alert_days_ahead,
      manual_cdi_annual_bps: wedding.manual_cdi_annual_bps, public_enabled: wedding.public_enabled,
      public_headline: wedding.public_headline, public_message: wedding.public_message,
      venue_name: wedding.venue_name, venue_address: wedding.venue_address, ceremony_at: wedding.ceremony_at
    }
  end

  def public_wedding(wedding)
    {
      name: wedding.name, slug: wedding.slug, wedding_date: wedding.wedding_date,
      headline: wedding.public_headline, message: wedding.public_message,
      venue_name: wedding.venue_name, venue_address: wedding.venue_address, ceremony_at: wedding.ceremony_at
    }
  end

  def membership(membership)
    {
      id: membership.id, role: membership.role, notify_due_digest: membership.notify_due_digest,
      user: user(membership.user)
    }
  end

  def invitation(invitation)
    {
      id: invitation.id, email: invitation.email, role: invitation.role, expires_at: invitation.expires_at,
      invited_by: invitation.invited_by.name, created_at: invitation.created_at
    }
  end

  def category(category)
    { id: category.id, name: category.name }
  end

  def budget_line(line)
    { id: line.id, category_id: line.category_id, description: line.description, planned_cents: line.planned_cents }
  end

  def vendor(vendor)
    {
      id: vendor.id, name: vendor.name, category_id: vendor.category_id, category_name: vendor.category&.name,
      contact_name: vendor.contact_name, phone: vendor.phone, email: vendor.email, document: vendor.document,
      notes: vendor.notes
    }
  end

  # installments: loaded with paid_cents (Installment.with_paid).
  def contract(contract, installments:, today: Date.current)
    paid = installments.sum(&:paid_cents)
    next_open = installments.find { |installment| installment.remaining_cents.positive? }
    {
      id: contract.id, vendor_id: contract.vendor_id, vendor_name: contract.vendor.name,
      category_id: contract.category_id, category_name: contract.category.name,
      description: contract.description, total_cents: contract.total_cents, paid_cents: paid,
      outstanding_cents: contract.total_cents - paid, signed_on: contract.signed_on, notes: contract.notes,
      next_due_on: next_open&.due_on,
      installments: installments.map { |installment| installment(installment, today: today) }
    }
  end

  def installment(installment, today: Date.current, with_contract: false)
    data = {
      id: installment.id, contract_id: installment.contract_id, number: installment.number,
      amount_cents: installment.amount_cents, paid_cents: installment.paid_cents,
      remaining_cents: installment.remaining_cents, due_on: installment.due_on,
      status: installment.status(today)
    }
    if with_contract
      contract = installment.contract
      data[:contract] = {
        id: contract.id, description: contract.description, vendor_id: contract.vendor_id,
        vendor_name: contract.vendor.name
      }
    end
    data
  end

  def payment(payment)
    allocations = payment.payment_allocations.sort_by(&:id)
    allocated = allocations.sum(&:amount_cents)
    {
      id: payment.id, account_id: payment.account_id, account_name: payment.account.name,
      vendor_id: payment.vendor_id, vendor_name: payment.vendor&.name,
      category_id: payment.category_id, category_name: payment.category&.name,
      paid_on: payment.paid_on, amount_cents: payment.amount_cents, payment_method: payment.payment_method,
      description: payment.description, notes: payment.notes,
      allocated_cents: allocated, unallocated_cents: payment.amount_cents - allocated,
      reconciled: payment.statement_line.present?,
      allocations: allocations.map { |allocation| allocation(allocation) }
    }
  end

  def allocation(allocation)
    installment = allocation.installment
    contract = installment.contract
    {
      id: allocation.id, installment_id: installment.id, amount_cents: allocation.amount_cents,
      installment_number: installment.number, installment_due_on: installment.due_on,
      contract_id: contract.id, contract_description: contract.description, vendor_name: contract.vendor.name
    }
  end

  def account(account, balance: nil)
    {
      id: account.id, name: account.name, kind: account.kind, institution: account.institution,
      yield_kind: account.yield_kind, yield_rate_bps: account.yield_rate_bps,
      monthly_contribution_cents: account.monthly_contribution_cents, archived: account.archived?,
      balance_cents: balance&.balance_cents, snapshot_on: balance&.snapshot_on
    }
  end

  def account_entry(entry)
    {
      id: entry.id, account_id: entry.account_id, kind: entry.kind, amount_cents: entry.amount_cents,
      occurred_on: entry.occurred_on, description: entry.description, reconciled: entry.statement_line.present?
    }
  end

  def balance_snapshot(snapshot)
    {
      id: snapshot.id, account_id: snapshot.account_id, observed_on: snapshot.observed_on,
      balance_cents: snapshot.balance_cents, note: snapshot.note
    }
  end

  def attachment(attachment)
    {
      id: attachment.id, contract_id: attachment.contract_id, payment_id: attachment.payment_id,
      filename: attachment.filename, content_type: attachment.content_type, byte_size: attachment.byte_size,
      status: attachment.status, created_at: attachment.created_at
    }
  end

  def audit_event(event)
    {
      id: event.id, action: event.action, auditable_type: event.auditable_type, auditable_id: event.auditable_id,
      summary: event.summary, changeset: event.changeset, user_name: event.user&.name, created_at: event.created_at
    }
  end

  def statement_import(statement_import, pending_count: nil)
    {
      id: statement_import.id, account_id: statement_import.account_id,
      account_name: statement_import.account.name, filename: statement_import.filename,
      file_format: statement_import.file_format, period_start: statement_import.period_start,
      period_end: statement_import.period_end, ledger_balance_cents: statement_import.ledger_balance_cents,
      ledger_balance_on: statement_import.ledger_balance_on, lines_count: statement_import.lines_count,
      duplicates_count: statement_import.duplicates_count, pending_count: pending_count,
      created_at: statement_import.created_at
    }
  end

  def statement_line(line, suggestions: nil)
    data = {
      id: line.id, statement_import_id: line.statement_import_id, account_id: line.account_id,
      posted_on: line.posted_on, amount_cents: line.amount_cents, description: line.description,
      state: line.state, payment_id: line.payment_id, account_entry_id: line.account_entry_id
    }
    if suggestions
      data[:suggestions] = {
        payments: suggestions[:payments].map do |payment|
          { id: payment.id, paid_on: payment.paid_on, amount_cents: payment.amount_cents,
            description: payment.description, vendor_name: payment.vendor&.name }
        end,
        account_entries: suggestions[:account_entries].map do |entry|
          { id: entry.id, occurred_on: entry.occurred_on, amount_cents: entry.amount_cents, kind: entry.kind,
            description: entry.description }
        end
      }
    end
    data
  end

  def guest(guest)
    {
      id: guest.id, name: guest.name, email: guest.email, phone: guest.phone, group_name: guest.group_name,
      party_size: guest.party_size, rsvp_status: guest.rsvp_status, confirmed_count: guest.confirmed_count,
      invite_code: guest.invite_code, message: guest.message, notes: guest.notes, responded_at: guest.responded_at
    }
  end

  # What a guest sees about their own invitation on the public page.
  def public_guest(guest)
    {
      name: guest.name, party_size: guest.party_size, rsvp_status: guest.rsvp_status,
      confirmed_count: guest.confirmed_count, message: guest.message
    }
  end

  def cdi(rate)
    {
      source: rate.source, as_of: rate.as_of, daily_rate_percent: (rate.daily_rate * 100).round(6),
      annual_rate_percent: (rate.annual_rate * 100).round(2)
    }
  end

  def cash_flow(result)
    projection = result[:projection]
    {
      opening_balance_cents: result[:opening_balance_cents],
      covered: projection.covered,
      first_shortfall_month: projection.first_shortfall_month,
      lowest_balance_cents: projection.lowest_balance_cents,
      final_balance_cents: projection.final_balance_cents,
      total_due_cents: projection.total_due_cents,
      total_contributions_cents: projection.total_contributions_cents,
      total_yield_cents: projection.total_yield_cents,
      cdi: cdi(result[:cdi]),
      months: projection.months.map(&:to_h)
    }
  end

  def dashboard(data)
    {
      today: data[:today], wedding_date: data[:wedding_date], days_until_wedding: data[:days_until_wedding],
      budget: data[:budget],
      cash_flow: cash_flow(data[:cash_flow]),
      alerts: data[:alerts].map { |installment| installment(installment, today: data[:today], with_contract: true) },
      overdue_count: data[:overdue_count], overdue_cents: data[:overdue_cents],
      guests: data[:guests], pending_statement_lines: data[:pending_statement_lines]
    }
  end
end
