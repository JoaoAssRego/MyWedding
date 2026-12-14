namespace :db do
  desc "Create the role the application connects as (needs DATABASE_ADMIN_URL, the administrator's connection)"
  task :app_role do
    admin_url = ENV["DATABASE_ADMIN_URL"].to_s
    if admin_url.empty?
      puts "db:app_role: DATABASE_ADMIN_URL is not set, nothing to do."
      next
    end

    require_relative "../../app/tenancy/app_role"
    result = AppRole.ensure!(admin_url: admin_url, app_url: ENV.fetch("DATABASE_URL"))
    puts "db:app_role: role #{result.name} #{result.created ? 'created' : 'already existed, password and attributes updated'}."
    puts "db:app_role: DATABASE_ADMIN_URL is no longer needed; remove it from the service's variables."
  end
end
