module Reports
  # Installments that need attention: overdue, or due within the wedding's
  # alert window. Used by the dashboard and by the daily e-mail digest.
  module Alerts
    def self.call(wedding:, today: Date.current)
      Installment.with_paid.open
        .where(installments: { due_on: ..(today + wedding.alert_days_ahead) })
        .includes(contract: :vendor)
        .order(:due_on, :id)
        .to_a
    end
  end
end
