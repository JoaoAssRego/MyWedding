require "test_helper"

# Runs against the real server: as its superuser, and as an administrator that
# is not one, which is what a managed database (Supabase) hands out.
class AppRoleTest < ActiveSupport::TestCase
  self.use_transactional_tests = false

  setup do
    app = URI.parse(ENV.fetch("DATABASE_URL"))
    @host = "#{app.host}:#{app.port || 5432}"
    # The superuser of compose.yaml and of the CI service.
    @admin_url = ENV.fetch("TEST_DATABASE_ADMIN_URL", "postgres://postgres:postgres@#{@host}/postgres")
    clean_up
  end

  teardown { clean_up }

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
    assert_match(/must not connect as the administrator/, error.message)
  end

  # --- an administrator that is not a superuser ------------------------------

  test "works for an administrator that is not a superuser, the first time and the next ones" do
    create_limited_admin
    first = AppRole.ensure!(admin_url: limited_admin_url, app_url: "postgres://#{role}:first-secret@#{@host}")
    second = AppRole.ensure!(admin_url: limited_admin_url, app_url: "postgres://#{role}:second-secret@#{@host}")

    assert first.created
    assert_not second.created
    assert_equal({ "rolcanlogin" => true, "rolcreatedb" => true, "rolsuper" => false, "rolbypassrls" => false }, attributes)
    assert connect_as("second-secret") { |connection| connection.exec("SELECT 1").ntuples == 1 }
  end

  test "in a database that already exists, the role may create its tables and gets nothing else" do
    create_limited_admin
    connect(user: limited_admin, password: "admin-secret") { |connection| connection.exec("CREATE DATABASE #{database}") }

    AppRole.ensure!(admin_url: limited_admin_url, app_url: "postgres://#{role}:first-secret@#{@host}/#{database}")

    assert_equal({ "rolcanlogin" => true, "rolcreatedb" => false, "rolsuper" => false, "rolbypassrls" => false }, attributes)
    connect_as("first-secret", dbname: database) do |connection|
      connection.exec("CREATE TABLE public.things (id bigint PRIMARY KEY)")
      assert_equal role, connection.exec("SELECT tableowner FROM pg_tables WHERE tablename = 'things'").getvalue(0, 0)
    end
  end

  # --- behind a connection pooler --------------------------------------------

  test "drops the pooler's tenant suffix from the login to find the role's name" do
    assert_equal "my_wedding",
      AppRole.role_name(login: "my_wedding.abcd1234", admin_login: "postgres.abcd1234", admin_role: "postgres")
  end

  test "leaves the login alone when the administrator's login has no suffix" do
    assert_equal "my_wedding", AppRole.role_name(login: "my_wedding", admin_login: "postgres", admin_role: "postgres")
    assert_equal "first.last", AppRole.role_name(login: "first.last", admin_login: "postgres", admin_role: "postgres")
    assert_equal "my_wedding", AppRole.role_name(login: "my_wedding", admin_login: "someone", admin_role: "postgres")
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

  # What a managed database hands out: it creates roles and databases and
  # bypasses row level security, but it is not a superuser.
  def limited_admin
    "mw_app_role_admin_#{Process.pid}"
  end

  def limited_admin_url
    "postgres://#{limited_admin}:admin-secret@#{@host}/postgres"
  end

  def database
    "mw_app_role_db_#{Process.pid}"
  end

  def create_limited_admin
    admin do |connection|
      connection.exec("CREATE ROLE #{limited_admin} LOGIN PASSWORD 'admin-secret' CREATEROLE CREATEDB BYPASSRLS")
    end
  end

  def admin(&)
    connect(url: @admin_url, &)
  end

  def connect_as(password, dbname: "postgres", &)
    connect(user: role, password: password, dbname: dbname, &)
  end

  def connect(url: nil, **options)
    uri = URI.parse(@admin_url)
    connection = url ? PG.connect(url) : PG.connect(host: uri.host, port: uri.port || 5432, dbname: "postgres", **options)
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

  def clean_up
    admin do |connection|
      connection.exec("SET client_min_messages = warning")
      connection.exec("DROP DATABASE IF EXISTS #{database} WITH (FORCE)")
      connection.exec("DROP ROLE IF EXISTS #{role}")
      connection.exec("DROP ROLE IF EXISTS #{limited_admin}")
    end
  end
end
