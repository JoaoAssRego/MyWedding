# Brings the database up to date as the server starts, in the server's own
# process: what `bin/rails db:prepare` does (create the database if it is
# missing, load db/structure.sql into an empty one, run pending migrations),
# without booting Rails a second time. The production image asks for it
# (Dockerfile.vercel); nothing else does.
if ENV["PREPARE_DATABASE_ON_BOOT"].present?
  Rails.application.config.after_initialize do
    ActiveRecord::Tasks::DatabaseTasks.prepare_all
  end
end
