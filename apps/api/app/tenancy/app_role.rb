require "pg"
require "uri"

# Creates the role the application connects as, on a managed Postgres that
# only hands out an administrator (Supabase, Railway and the like).
#
# Row level security does not apply to superusers nor to BYPASSRLS roles
# (docs/adr/0003), and the administrator of a managed database is one or the
# other, so the application must not connect as it. Where the database is ours
# (compose.yaml, compose.production.yaml) an init script creates the role. A
# managed database runs no script of ours, so this does the same job from the
# application's container, with the administrator's connection given in
# DATABASE_ADMIN_URL. The role's name and password are the ones in
# DATABASE_URL, so the two can never disagree.
#
# Two shapes of DATABASE_URL are supported:
#
#   - without a database name: the role gets CREATEDB and Rails creates the
#     application's own database, which the role then owns;
#   - naming a database that already exists (Supabase's "postgres"): the role
#     gets the right to create its tables in that database's public schema,
#     and nothing else.
#
# It needs neither Rails nor the application's own connection.
class AppRole
  Result = Data.define(:name, :created)

  def self.ensure!(admin_url:, app_url:)
    new(admin_url: admin_url, app_url: app_url).ensure!
  end

  # A connection pooler in front of the server (Supabase's) wants the login as
  # "role.tenant". The administrator's login shows which suffix that is: it is
  # whatever follows the role the server says we are.
  def self.role_name(login:, admin_login:, admin_role:)
    suffix = admin_login.delete_prefix(admin_role)
    return login unless admin_login.start_with?(admin_role) && suffix.start_with?(".")

    login.delete_suffix(suffix)
  end

  def initialize(admin_url:, app_url:)
    @admin_url = admin_url
    app = URI.parse(app_url)
    @login = URI.decode_www_form_component(app.user.to_s)
    @password = URI.decode_www_form_component(app.password.to_s)
    @database = URI.decode_www_form_component(app.path.to_s.delete_prefix("/"))
    raise ArgumentError, "DATABASE_URL must carry the application role and its password" if @login.empty? || @password.empty?
  end

  def ensure!
    admin = PG.connect(@admin_url)
    admin_role = admin.exec("SELECT current_user").getvalue(0, 0)
    name = self.class.role_name(login: @login, admin_login: admin.user, admin_role: admin_role)
    if name == admin_role
      raise ArgumentError, "DATABASE_URL uses the same role as DATABASE_ADMIN_URL: the application must not connect as the administrator"
    end

    shared_database = database_exists?(admin)
    created = create_or_alter(admin, name, createdb: !shared_database)
    grant_public_schema(name) if shared_database
    assert_enforceable!(admin, name)
    Result.new(name: name, created: created)
  ensure
    admin&.close
  end

  private

  def database_exists?(admin)
    return false if @database.empty?

    admin.exec_params("SELECT 1 FROM pg_database WHERE datname = $1", [ @database ]).ntuples.positive?
  end

  # Only what has to change is named. An administrator that is not a superuser
  # (the usual case on a managed database) may not even mention SUPERUSER in
  # ALTER ROLE, and a new role is NOSUPERUSER NOBYPASSRLS by default.
  def create_or_alter(admin, name, createdb:)
    current = admin.exec_params(
      "SELECT rolcanlogin, rolcreatedb, rolsuper, rolbypassrls FROM pg_roles WHERE rolname = $1", [ name ]
    ).first

    # A role cannot be a bind parameter; both values go through libpq's quoting.
    options = [ "PASSWORD #{admin.escape_literal(@password)}" ]
    options << "LOGIN" unless current && current["rolcanlogin"] == "t"
    options << "CREATEDB" if createdb && !(current && current["rolcreatedb"] == "t")
    options << "NOSUPERUSER" if current && current["rolsuper"] == "t"
    options << "NOBYPASSRLS" if current && current["rolbypassrls"] == "t"

    admin.exec("#{current ? 'ALTER' : 'CREATE'} ROLE #{admin.quote_ident(name)} #{options.join(' ')}")
    current.nil?
  end

  # Since Postgres 15 only the owner of a database may create tables in its
  # public schema. Privileges on a schema are granted from inside its database.
  def grant_public_schema(name)
    uri = URI.parse(@admin_url)
    uri.path = "/#{URI.encode_www_form_component(@database)}"
    database = PG.connect(uri.to_s)
    database.exec("SET client_min_messages = warning")
    database.exec("GRANT USAGE, CREATE ON SCHEMA public TO #{database.quote_ident(name)}")
    allowed = database.exec_params("SELECT has_schema_privilege($1, 'public', 'CREATE')", [ name ]).getvalue(0, 0) == "t"
    raise "The administrator could not let #{name} create tables in the public schema of #{@database}" unless allowed
  ensure
    database&.close
  end

  def assert_enforceable!(admin, name)
    bypasses = admin.exec_params("SELECT rolsuper OR rolbypassrls FROM pg_roles WHERE rolname = $1", [ name ]).getvalue(0, 0) == "t"
    raise "Role #{name} would bypass row level security" if bypasses
  end
end
