# Helpers for tests that go through HTTP.
module ApiHelpers
  def sign_in(user)
    post "/api/v1/session", params: { email: user.email, password: Builders::PASSWORD }, as: :json
    assert_response :created
  end

  # The "data" key of the last response.
  def data
    response.parsed_body["data"]
  end

  def error
    response.parsed_body["error"]
  end

  def api_get(path, **params)
    get "/api/v1#{path}", params: params
  end

  def api_post(path, body = {})
    post "/api/v1#{path}", params: body, as: :json
  end

  def api_patch(path, body = {})
    patch "/api/v1#{path}", params: body, as: :json
  end

  def api_put(path, body = {})
    put "/api/v1#{path}", params: body, as: :json
  end

  def api_delete(path)
    delete "/api/v1#{path}"
  end
end
