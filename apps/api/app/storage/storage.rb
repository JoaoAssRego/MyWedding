# Object storage for attachments. The application only needs four things from
# it, so that is the whole interface; the S3 adapter talks to MinIO locally
# and to R2 in production, and the memory adapter stands in during tests.
module Storage
  class Error < StandardError; end

  UPLOAD_EXPIRES_IN = 10.minutes
  DOWNLOAD_EXPIRES_IN = 5.minutes

  class << self
    attr_writer :adapter

    def adapter
      @adapter ||= S3Adapter.new(Rails.configuration.x.storage)
    end

    delegate :presigned_upload, :presigned_download_url, :size_of, :delete, to: :adapter
  end
end
