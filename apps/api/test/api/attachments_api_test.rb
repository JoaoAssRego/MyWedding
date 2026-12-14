require "test_helper"

class AttachmentsApiTest < ActionDispatch::IntegrationTest
  setup do
    @wedding, @owner = create_wedding
    @contract = in_wedding(@wedding) { create_contract }
    sign_in @owner
  end

  def request_upload(**overrides)
    api_post "/attachments", { contract_id: @contract.id, filename: "contrato assinado.pdf",
      content_type: "application/pdf", byte_size: 48_211 }.merge(overrides)
  end

  test "an upload is presigned, confirmed against storage and then listed" do
    request_upload
    assert_response :created
    assert_equal "pending", data["status"]
    assert_equal "PUT", data["upload"]["method"]
    assert_equal "application/pdf", data["upload"]["headers"]["Content-Type"]
    id = data["id"]
    key = in_wedding(@wedding) { Attachment.find(id).storage_key }
    assert_match %r{\Aweddings/#{@wedding.id}/[0-9a-f-]{36}\z}, key
    refute_match "contrato", key

    # Not listed while the bytes have not arrived.
    api_get "/attachments", contract_id: @contract.id
    assert_empty data

    Storage.adapter.store(key, 48_211)
    api_post "/attachments/#{id}/complete"
    assert_response :ok
    assert_equal "uploaded", data["status"]

    api_get "/attachments", contract_id: @contract.id
    assert_equal [ "contrato assinado.pdf" ], data.map { |attachment| attachment["filename"] }

    api_get "/attachments/#{id}/download"
    assert_response :ok
    assert_match key, data["url"]
  end

  test "completing an upload that never reached storage is refused" do
    request_upload
    api_post "/attachments/#{data['id']}/complete"

    assert_response :conflict
    assert_equal "upload_missing", error["code"]
  end

  test "completing an upload with a different size than declared is refused" do
    request_upload
    id = data["id"]
    Storage.adapter.store(in_wedding(@wedding) { Attachment.find(id).storage_key }, 999)

    api_post "/attachments/#{id}/complete"
    assert_response :conflict
  end

  test "a file type outside the list and a file above 25 MB are refused" do
    request_upload(content_type: "application/x-msdownload", filename: "virus.exe")
    assert_response :unprocessable_content
    assert_equal %w[content_type], error["fields"].keys

    request_upload(byte_size: 26.megabytes)
    assert_response :unprocessable_content
    assert_equal %w[byte_size], error["fields"].keys
  end

  test "an attachment needs exactly one owner" do
    api_post "/attachments", filename: "a.pdf", content_type: "application/pdf", byte_size: 10
    assert_response :unprocessable_content
  end

  test "a pending attachment cannot be downloaded" do
    request_upload
    api_get "/attachments/#{data['id']}/download"

    assert_response :not_found
  end

  test "deleting removes the row and the stored object" do
    request_upload
    id = data["id"]
    key = in_wedding(@wedding) { Attachment.find(id).storage_key }
    Storage.adapter.store(key, 48_211)
    api_post "/attachments/#{id}/complete"

    api_delete "/attachments/#{id}"
    assert_response :no_content
    assert_nil Storage.adapter.size_of(key)
  end

  def s3_adapter
    Storage::S3Adapter.new(
      endpoint: "http://minio:9000", public_endpoint: "http://localhost:9000", bucket: "my-wedding-test",
      region: "us-east-1", access_key_id: "test-key", secret_access_key: "test-secret"
    )
  end

  test "the S3 adapter signs a download URL that names the file" do
    url = s3_adapter.presigned_download_url(key: "weddings/1/abc", filename: "contrato assinado.pdf",
      content_type: "application/pdf")
    query = URI.decode_www_form(URI(url).query).to_h

    assert_match "contrato assinado.pdf", query.fetch("response-content-disposition")
    assert_equal "application/pdf", query.fetch("response-content-type")
    assert_equal "300", query.fetch("X-Amz-Expires")
  end

  test "the S3 adapter signs content type and length into the upload URL" do
    adapter = s3_adapter
    upload = adapter.presigned_upload(key: "weddings/1/abc", content_type: "application/pdf", byte_size: 123)
    uri = URI(upload[:url])
    signed_headers = URI.decode_www_form(uri.query).to_h.fetch("X-Amz-SignedHeaders")

    assert_equal "localhost", uri.host
    assert_equal "/my-wedding-test/weddings/1/abc", uri.path
    assert_includes signed_headers.split(";"), "content-length"
    assert_includes signed_headers.split(";"), "content-type"
  end
end
