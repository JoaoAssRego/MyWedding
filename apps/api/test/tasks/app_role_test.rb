require "test_helper"

# Runs against the real server, as the superuser a managed database hands out.
class AppRoleTest < ActiveSupport::TestCase
  self.use_transactional_tests = false


  setup do
    app = URI.parse(ENV.fetch("DATABASE_URL"))
    @host = "#{app.host}:#{app.port || 5432}"
    # The superuser of compose.yaml and of the CI service.
    @admin_url = ENV.fetch("TEST_DATABASE_ADMIN_URL", "postgres://postgres:postgres@#{@host}/postgres")
    drop_role
  end

  teardown { drop_role }

  test "creates a login role that is not a superuser and does not bypass row level security" do
    result = AppRole.ensure!(admin_url: @admin_url, app_url: "postgres://#{role}:first-secret@#{@host}")

    assert_equal role, result.name
    assert result.created
    assert_equal({ "rolcanlogin" => true, "rolcreatedb" => true, "rolsuper" => false, "rolbypassrls" => false }, attributes)
    assert_equal role, connect_as("first-secret") { |connection| connection.exec("SELECT current_user").getvalue(0, 0) }
  end

  test "run again, it keeps the role and makes the password the one in DATABASE_URL" do
    AppRole.ensure!(admin_url: @admin_url, app_url: "postgres://#{role}:first-secret@#{@host}")
    result = AppRole.ensure!(admin_url: @admin_url, app_url: "postgres://#{role}:second%20secret'@#{@host}")

    assert_not result.created
    assert connect_as("second secret'") { |connection| connection.exec("SELECT 1").ntuples == 1 }
    assert_raises(PG::ConnectionBad) { connect_as("first-secret") { nil } }
  end

  test "takes a superuser's privileges away if the role already had them" do
    admin { |connection| connection.exec("CREATE ROLE #{role} LOGIN PASSWORD 'x' SUPERUSER BYPASSRLS") }
    AppRole.ensure!(admin_url: @admin_url, app_url: "postgres://#{role}:first-secret@#{@host}")

    assert_equal false, attributes["rolsuper"]
    assert_equal false, attributes["rolbypassrls"]
  end

  test "refuses to let the application connect as the superuser itself" do
    error = assert_raises(ArgumentError) { AppRole.ensure!(admin_url: @admin_url, app_url: @admin_url) }
    assert_match(/must not connect as a superuser/, error.message)
  end

  test "refuses a DATABASE_URL without a role or a password" do
    assert_raises(ArgumentError) { AppRole.ensure!(admin_url: @admin_url, app_url: "postgres://#{@host}") }
    assert_raises(ArgumentError) { AppRole.ensure!(admin_url: @admin_url, app_url: "postgres://#{role}@#{@host}") }
  end

  private

  # The suite runs in parallel processes against one server, and roles belong
  # to the server, not to a database: each process gets a role of its own. A
  # method, not a constant: the class is loaded before the workers are forked.
  def role
    "mw_app_role_test_#{Process.pid}"
  end

  def admin
    connection = PG.connect(@admin_url)
    yield connection
  ensure
    connection&.close
  end

  def connect_as(password)
    connection = PG.connect(host: URI.parse(@admin_url).host, port: URI.parse(@admin_url).port || 5432,
      dbname: "postgres", user: role, password: password)
    yield connection
  ensure
    connection&.close
  end

  def attributes
    admin do |connection|
      row = connection.exec_params(
        "SELECT rolcanlogin, rolcreatedb, rolsuper, rolbypassrls FROM pg_roles WHERE rolname = $1", [ role ]
      ).first
      row.transform_values { |value| value == "t" }
    end
  end

  def drop_role
    admin { |connection| connection.exec("SET client_min_messages = warning; DROP ROLE IF EXISTS #{role}") }
  end
end
