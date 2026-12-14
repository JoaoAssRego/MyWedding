require "aws-sdk-s3"
require "action_dispatch/http/content_disposition"

module Storage
  class S3Adapter
    def initialize(config)
      @config = config
      @bucket = config.fetch(:bucket)
    end

    # A URL the browser can PUT the file to. Content-Type and Content-Length
    # are part of the signature: a different file than the one declared is
    # refused by the storage itself.
    def presigned_upload(key:, content_type:, byte_size:)
      # The SDK leaves Content-Length out of the signature unless asked to
      # keep it: proxies may rewrite it. Here it must be kept, on purpose.
      url = public_presigner.presigned_url(
        :put_object, bucket: @bucket, key: key, content_type: content_type, content_length: byte_size,
        expires_in: UPLOAD_EXPIRES_IN.to_i, whitelist_headers: [ "content-length" ]
      )
      { url: url, method: "PUT", headers: { "Content-Type" => content_type } }
    end

    def presigned_download_url(key:, filename:, content_type:)
      disposition = ActionDispatch::Http::ContentDisposition.format(disposition: "inline", filename: filename)
      public_presigner.presigned_url(
        :get_object, bucket: @bucket, key: key, expires_in: DOWNLOAD_EXPIRES_IN.to_i,
        response_content_disposition: disposition, response_content_type: content_type
      )
    end

    # Size in bytes of the stored object, or nil when it is not there.
    def size_of(key)
      client.head_object(bucket: @bucket, key: key).content_length
    rescue Aws::S3::Errors::NotFound, Aws::S3::Errors::NoSuchKey
      nil
    rescue Aws::Errors::ServiceError, Seahorse::Client::NetworkingError => error
      raise Error, error.message
    end

    def delete(key)
      client.delete_object(bucket: @bucket, key: key)
      true
    rescue Aws::Errors::ServiceError, Seahorse::Client::NetworkingError => error
      raise Error, error.message
    end

    # Creates the bucket when it is missing. Returns true when it was created.
    def ensure_bucket
      client.head_bucket(bucket: @bucket)
      false
    rescue Aws::S3::Errors::NotFound, Aws::S3::Errors::NoSuchBucket
      client.create_bucket(bucket: @bucket)
      true
    rescue Aws::Errors::ServiceError, Seahorse::Client::NetworkingError => error
      raise Error, error.message
    end

    private

    def client
      @client ||= build_client(@config[:endpoint])
    end

    # Presigned URLs are opened by the browser, which reaches the storage at a
    # different address than the API does inside the Compose network.
    def public_presigner
      @public_presigner ||= Aws::S3::Presigner.new(client: build_client(@config[:public_endpoint]))
    end

    def build_client(endpoint)
      options = {
        region: @config.fetch(:region),
        access_key_id: @config[:access_key_id],
        secret_access_key: @config[:secret_access_key]
      }.compact
      options.merge!(endpoint: endpoint, force_path_style: true) if endpoint.present?
      Aws::S3::Client.new(**options)
    end
  end
end
