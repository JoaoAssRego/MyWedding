require_relative "boot"

require "rails"
# Pick the frameworks you want:
require "active_model/railtie"
require "active_job/railtie"
require "active_record/railtie"
# require "active_storage/engine"
require "action_controller/railtie"
require "action_mailer/railtie"
# require "action_mailbox/engine"
# require "action_text/engine"
require "action_view/railtie"
# require "action_cable/engine"
require "rails/test_unit/railtie"

# Require the gems listed in Gemfile, including any gems
# you've limited to :test, :development, or :production.
Bundler.require(*Rails.groups)

module MyWedding
  class Application < Rails::Application
    # Initialize configuration defaults for originally generated Rails version.
    config.load_defaults 8.1

    # Please, add to the `ignore` list any other `lib` subdirectories that do
    # not contain `.rb` files, or that should not be reloaded or eager loaded.
    # Common ones are `templates`, `generators`, or `middleware`, for example.
    config.autoload_lib(ignore: %w[assets tasks])

    # Only loads a smaller set of middleware suitable for API only apps.
    config.api_only = true

    # The session lives in an httpOnly cookie (docs/adr/0002), so the cookie
    # middleware that API mode leaves out comes back.
    config.middleware.use ActionDispatch::Cookies

    # Due dates are Brazilian calendar days: "today" must not roll over at 21:00.
    config.time_zone = "America/Sao_Paulo"

    # Messages a person reads are in Portuguese; code stays in English.
    config.i18n.default_locale = :"pt-BR"
    config.i18n.available_locales = %i[pt-BR en]

    # Row level security policies, functions and triggers do not fit in
    # schema.rb, so the schema is dumped as SQL (docs/adr/0003).
    config.active_record.schema_format = :sql

    config.active_job.queue_adapter = :solid_queue

    # Origins allowed to send state-changing requests with the session cookie.
    config.x.web_origins = ENV.fetch("WEB_ORIGIN", "http://localhost:5173").split(",").map(&:strip)
    config.x.allow_signup = ENV.fetch("ALLOW_SIGNUP", "true") == "true"
    # The secret a scheduler sends to run the daily jobs (Api::CronController).
    config.x.cron_secret = ENV["CRON_SECRET"].presence
    config.x.mail_from = ENV.fetch("MAIL_FROM", "MyWedding <no-reply@mywedding.localhost>")

    # .presence: a variable set to "" (a blank line in an env file) means "not set".
    config.x.storage = {
      endpoint: ENV["S3_ENDPOINT"].presence,
      public_endpoint: ENV["S3_PUBLIC_ENDPOINT"].presence || ENV["S3_ENDPOINT"].presence,
      bucket: ENV.fetch("S3_BUCKET", "my-wedding-dev"),
      region: ENV.fetch("S3_REGION", "us-east-1"),
      access_key_id: ENV["S3_ACCESS_KEY_ID"].presence,
      secret_access_key: ENV["S3_SECRET_ACCESS_KEY"].presence
    }
  end
end
