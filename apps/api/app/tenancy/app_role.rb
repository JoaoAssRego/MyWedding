require "pg"
require "uri"

# Creates the role the application connects as, on hosts that only hand out a
# superuser (a managed Postgres such as Railway's).
#
# Row level security does not apply to superusers (docs/adr/0003), so the
# application must not connect as one. Where the database is ours
# (compose.yaml, compose.production.yaml) an init script creates the role. A
# managed database runs no script of ours, so this does the same job from the
# application's container, once, with the superuser connection given in
# DATABASE_ADMIN_URL. The role's name and password are the ones in
# DATABASE_URL, so the two can never disagree.
#
# It needs neither Rails nor the application's own connection.
class AppRole
  Result = Data.define(:name, :created)

  def self.ensure!(admin_url:, app_url:)
    new(admin_url: admin_url, app_url: app_url).ensure!
  end

  def initialize(admin_url:, app_url:)
    @admin_url = admin_url
    app = URI.parse(app_url)
    @name = URI.decode_www_form_component(app.user.to_s)
    @password = URI.decode_www_form_component(app.password.to_s)
    raise ArgumentError, "DATABASE_URL must carry the application role and its password" if @name.empty? || @password.empty?
  end

  def ensure!
    admin = PG.connect(@admin_url)
    if @name == admin.user
      raise ArgumentError, "DATABASE_URL uses the same role as DATABASE_ADMIN_URL: the application must not connect as a superuser"
    end

    exists = admin.exec_params("SELECT 1 FROM pg_roles WHERE rolname = $1", [ @name ]).ntuples.positive?
    # A role cannot be a bind parameter; both values go through libpq's quoting.
    admin.exec(format(
      "%<verb>s ROLE %<name>s LOGIN PASSWORD %<password>s CREATEDB NOSUPERUSER NOBYPASSRLS",
      verb: exists ? "ALTER" : "CREATE", name: admin.quote_ident(@name), password: admin.escape_literal(@password)
    ))
    Result.new(name: @name, created: !exists)
  ensure
    admin&.close
  end
end
