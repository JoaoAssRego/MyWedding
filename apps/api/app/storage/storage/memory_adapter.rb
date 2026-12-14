module Storage
  # Keeps "objects" in a hash. For tests: no network, same interface.
  class MemoryAdapter
    attr_reader :objects

    def initialize
      @objects = {}
    end

    def presigned_upload(key:, content_type:, byte_size:)
      { url: "https://storage.test/#{key}?upload", method: "PUT", headers: { "Content-Type" => content_type } }
    end

    def presigned_download_url(key:, filename:, content_type:)
      "https://storage.test/#{key}?download=#{ERB::Util.url_encode(filename)}"
    end

    def size_of(key)
      @objects[key]
    end

    def delete(key)
      @objects.delete(key)
      true
    end

    def ensure_bucket
      false
    end

    # What a browser PUT would do.
    def store(key, byte_size)
      @objects[key] = byte_size
    end
  end
end
