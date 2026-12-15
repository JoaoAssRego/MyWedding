module Reports
  # Everything the first screen shows, in one response.
  module Dashboard
    def self.call(wedding:, today: Date.current)
      budget = Budget.call(wedding: wedding)
      cash_flow = CashFlow.call(wedding: wedding, today: today)
      alerts = Alerts.call(wedding: wedding, today: today)
      overdue = alerts.select { |installment| installment.due_on < today }
      monthly = Monthly.call(wedding: wedding, month: today, today: today)

      {
        today: today,
        wedding_date: wedding.wedding_date,
        days_until_wedding: wedding.days_until(today),
        budget: budget,
        cash_flow: cash_flow,
        alerts: alerts,
        overdue_count: overdue.size,
        overdue_cents: overdue.sum(&:remaining_cents),
        guests: guest_counts,
        pending_statement_lines: StatementLine.unresolved.count,
        # This month at a glance; the monthly page has the rest.
        month: monthly[:totals].merge(month: monthly[:month], income_cents: monthly[:income_cents])
      }
    end

    def self.guest_counts
      invited = Guest.sum(:party_size)
      confirmed = Guest.where(rsvp_status: "confirmed").sum(:confirmed_count)
      by_status = Guest.group(:rsvp_status).count
      {
        invitations: by_status.values.sum, invited_people: invited, confirmed_people: confirmed,
        pending: by_status.fetch("pending", 0), confirmed: by_status.fetch("confirmed", 0),
        declined: by_status.fetch("declined", 0)
      }
    end
    private_class_method :guest_counts
  end
end
