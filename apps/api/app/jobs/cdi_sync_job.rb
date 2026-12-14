# Brings the CDI series up to date, once a day (config/recurring.yml).
# Safe to run again: the upsert is keyed by date.
class CdiSyncJob < ApplicationJob
  # First run: enough history to calibrate the projection.
  BACKFILL = 60.days

  # A failure is not retried: tomorrow's run fetches the missing days, and
  # the projection falls back to the manual rate in the meantime.
  def perform(client: Bcb::SgsClient.new, today: Date.current)
    from = CdiRate.latest_date&.next_day || (today - BACKFILL)
    return 0 if from > today

    rates = client.daily_rates(from: from, to: today)
    return 0 if rates.empty?

    now = Time.current
    rows = rates.map { |rate| rate.merge(created_at: now, updated_at: now) }
    CdiRate.upsert_all(rows, unique_by: :date, update_only: %i[daily_rate_percent])
    rates.size
  rescue Bcb::Error => error
    Rails.logger.warn("CdiSyncJob: #{error.message}")
    0
  end
end
