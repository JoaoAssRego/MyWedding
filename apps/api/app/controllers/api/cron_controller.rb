module Api
  # The daily jobs, as endpoints a scheduler calls.
  #
  # Where one process stays up (compose.production.yaml), Solid Queue runs the
  # schedule in config/recurring.yml. A host that stops the container when no
  # request is being served (Vercel) cannot keep a scheduler alive, so there
  # the platform's cron calls these URLs instead. The jobs are the same and
  # are safe to run twice.
  #
  # There is no session here: the caller proves itself with the secret in
  # CRON_SECRET, sent as "Authorization: Bearer <secret>" (what Vercel Cron
  # does). Without CRON_SECRET the endpoints do not exist.
  class CronController < ApplicationController
    TASKS = {
      "cdi_sync" => -> { CdiSyncJob.perform_now },
      "due_digest" => -> { DueDigestJob.perform_now && nil },
      "cleanup" => -> { Session.expired.delete_all }
    }.freeze

    before_action :require_secret

    def run
      task = TASKS[params[:task].to_s]
      return head :not_found unless task

      started = Process.clock_gettime(Process::CLOCK_MONOTONIC)
      result = task.call
      seconds = (Process.clock_gettime(Process::CLOCK_MONOTONIC) - started).round(2)
      Rails.logger.info("Cron #{params[:task]}: #{result.inspect} in #{seconds}s")
      render json: { data: { task: params[:task], result: result, seconds: seconds } }
    end

    private

    def require_secret
      secret = Rails.configuration.x.cron_secret
      return head :not_found if secret.blank?

      given = request.authorization.to_s
      return if ActiveSupport::SecurityUtils.secure_compare(given, "Bearer #{secret}")

      head :unauthorized
    end
  end
end
