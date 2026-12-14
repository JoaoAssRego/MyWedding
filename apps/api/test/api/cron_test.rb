require "test_helper"

class CronTest < ActionDispatch::IntegrationTest
  include ActionMailer::TestHelper

  SECRET = "a-secret-only-the-scheduler-knows".freeze

  setup do
    @previous = Rails.configuration.x.cron_secret
    Rails.configuration.x.cron_secret = SECRET
  end

  teardown { Rails.configuration.x.cron_secret = @previous }

  test "without CRON_SECRET the endpoints do not exist" do
    Rails.configuration.x.cron_secret = nil

    get "/api/cron/cleanup", headers: { "Authorization" => "Bearer " }
    assert_response :not_found
  end

  test "refuses a request without the secret or with a wrong one" do
    get "/api/cron/cleanup"
    assert_response :unauthorized

    get "/api/cron/cleanup", headers: { "Authorization" => "Bearer wrong" }
    assert_response :unauthorized

    get "/api/cron/cleanup", headers: { "Authorization" => SECRET }
    assert_response :unauthorized
  end

  test "an unknown task is not found" do
    get "/api/cron/drop_everything", headers: authorized
    assert_response :not_found
  end

  test "cleanup deletes the expired sessions and keeps the others" do
    user = create_user
    Session.start!(user: user, wedding: nil, user_agent: "test", ip_address: "127.0.0.1")
    expired, = Session.start!(user: user, wedding: nil, user_agent: "test", ip_address: "127.0.0.1")
    expired.update_columns(expires_at: 1.minute.ago)

    get "/api/cron/cleanup", headers: authorized
    assert_response :success
    assert_equal "cleanup", data["task"]
    assert_equal 1, data["result"]
    assert_equal 1, Session.where(user: user).count
  end

  test "due_digest sends each wedding its digest once, even when called twice" do
    wedding, owner = create_wedding
    in_wedding(wedding) { create_contract(total_cents: 900_00, count: 1, first_due_on: Date.current + 2) }

    assert_emails 1 do
      2.times do
        get "/api/cron/due_digest", headers: authorized
        assert_response :success
      end
    end
    assert_equal [ owner.email ], ActionMailer::Base.deliveries.last.to
  end

  test "cdi_sync answers even when the Central Bank does not" do
    failing = Class.new { def daily_rates(**) = raise(Bcb::Error, "down") }
    original = Bcb::SgsClient.method(:new)
    Bcb::SgsClient.define_singleton_method(:new) { |*| failing.new }

    get "/api/cron/cdi_sync", headers: authorized
    assert_response :success
    assert_equal 0, data["result"]
  ensure
    Bcb::SgsClient.define_singleton_method(:new, original)
  end

  private

  def authorized
    { "Authorization" => "Bearer #{SECRET}" }
  end
end
