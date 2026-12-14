namespace :storage do
  desc "Create the attachments bucket when it does not exist (development and first deploy)"
  task setup: :environment do
    created = Storage.adapter.ensure_bucket
    puts created ? "Bucket created." : "Bucket already there."
  rescue Storage::Error => error
    # Attachments are one feature among many: the app still starts without storage.
    warn "storage:setup skipped: #{error.message}"
  end
end
