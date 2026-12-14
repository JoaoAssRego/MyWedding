class ApplicationMailer < ActionMailer::Base
  default from: -> { Rails.configuration.x.mail_from }
  layout "mailer"

  private

  def web_url(path)
    "#{Rails.configuration.x.web_origins.first}#{path}"
  end
end
