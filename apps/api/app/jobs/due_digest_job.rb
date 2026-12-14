# Once a day, e-mails each wedding's members the installments that are overdue
# or about to be due. One digest per wedding per day: the DueDigest row is
# written in the same transaction, so running the job twice sends nothing new.
class DueDigestJob < ApplicationJob
  def perform(today: Date.current)
    Wedding.find_each { |wedding| deliver_for(wedding, today) }
  end

  private

  def deliver_for(wedding, today)
    Tenant.with(wedding) do
      next if DueDigest.exists?(sent_on: today)

      installments = Reports::Alerts.call(wedding: wedding, today: today)
      next if installments.empty?

      recipients = wedding.memberships.where(notify_due_digest: true).includes(:user).map(&:user)
      DueDigest.create!(sent_on: today, installments_count: installments.size, recipients_count: recipients.size)
      recipients.each do |user|
        DueDigestMailer.digest(wedding: wedding, user: user, installments: installments, today: today).deliver_now
      end
    end
  rescue StandardError => error
    # One wedding failing (a bad address, SMTP down) must not stop the others.
    Rails.logger.error("DueDigestJob: wedding #{wedding.id}: #{error.class}: #{error.message}")
  end
end
