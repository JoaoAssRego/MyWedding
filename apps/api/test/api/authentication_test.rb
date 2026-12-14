require "test_helper"

class AuthenticationTest < ActionDispatch::IntegrationTest
  test "signing up creates the user, the wedding and an owner session" do
    api_post "/signup", name: "Ana Souza", email: "Ana@Example.com", password: "senha-de-teste",
      wedding: { name: "Ana & Bruno", wedding_date: "2027-10-09" }

    assert_response :created
    assert_equal "ana@example.com", data["user"]["email"]
    assert_equal "Ana & Bruno", data["wedding"]["name"]
    assert_equal "owner", data["role"]

    api_get "/session"
    assert_response :ok
    assert_equal "ana-bruno", data["wedding"]["slug"]
  end

  test "signing up with a short password explains what is wrong, in Portuguese" do
    api_post "/signup", name: "Ana", email: "ana@example.com", password: "curta"

    assert_response :unprocessable_content
    assert_equal "validation_failed", error["code"]
    assert_equal [ "é muito curto (mínimo: 8 caracteres)" ], error["fields"]["password"]
    assert_equal 0, User.count
  end

  test "signing up fails as a whole: no user is left behind when the wedding is invalid" do
    api_post "/signup", name: "Ana", email: "ana@example.com", password: "senha-de-teste",
      wedding: { name: "x" * 200 }

    assert_response :unprocessable_content
    assert_equal 0, User.count
    assert_equal 0, Wedding.count
  end

  test "signing up can be switched off" do
    Rails.configuration.x.allow_signup = false
    api_post "/signup", name: "Ana", email: "ana@example.com", password: "senha-de-teste"

    assert_response :forbidden
    assert_equal "signup_disabled", error["code"]
  ensure
    Rails.configuration.x.allow_signup = true
  end

  test "logging in sets an httpOnly, SameSite=Lax cookie" do
    _, owner = create_wedding
    sign_in owner

    cookie = response.headers["Set-Cookie"].to_s
    assert_match(/mw_session=/, cookie)
    assert_match(/httponly/i, cookie)
    assert_match(/samesite=lax/i, cookie)
    refute_match Builders::PASSWORD, response.body
  end

  test "a wrong password and an unknown e-mail get the same answer" do
    _, owner = create_wedding

    api_post "/session", email: owner.email, password: "errada"
    assert_response :unauthorized
    wrong_password = response.parsed_body

    api_post "/session", email: "ninguem@example.com", password: "errada"
    assert_response :unauthorized
    assert_equal wrong_password, response.parsed_body
  end

  test "without a session every finance endpoint answers 401" do
    %w[/categories /contracts /payments /dashboard /wedding /audit_events].each do |path|
      api_get path

      assert_response :unauthorized, "GET #{path} must require a session"
      assert_equal "unauthenticated", error["code"]
    end
  end

  test "logging out ends the session on the server, not only in the browser" do
    _, owner = create_wedding
    sign_in owner
    stolen_cookie = cookies["mw_session"]

    api_delete "/session"
    assert_response :no_content

    cookies["mw_session"] = stolen_cookie
    api_get "/session"
    assert_response :unauthorized
  end

  test "an expired session is refused" do
    _, owner = create_wedding
    sign_in owner
    Session.update_all(expires_at: 1.minute.ago)

    api_get "/session"
    assert_response :unauthorized
  end

  test "a state-changing request from another origin is refused" do
    _, owner = create_wedding
    sign_in owner

    post "/api/v1/categories", params: { name: "Buffet" }, as: :json, headers: { "Origin" => "https://evil.example" }
    assert_response :forbidden
    assert_equal "forbidden_origin", error["code"]

    post "/api/v1/categories", params: { name: "Buffet" }, as: :json, headers: { "Origin" => "http://localhost:5173" }
    assert_response :created
  end

  test "changing the password needs the current one and logs out the other devices" do
    _, owner = create_wedding
    Session.start!(user: owner, wedding: nil)
    sign_in owner

    api_patch "/profile", password: "nova-senha-segura", current_password: "errada"
    assert_response :unprocessable_content

    api_patch "/profile", password: "nova-senha-segura", current_password: Builders::PASSWORD
    assert_response :ok
    assert_equal 1, owner.sessions.count
    assert owner.reload.authenticate("nova-senha-segura")
  end

  test "malformed JSON is a 400, not a 500" do
    _, owner = create_wedding
    sign_in owner

    post "/api/v1/categories", params: "{not json", headers: { "Content-Type" => "application/json" }
    assert_response :bad_request
  end
end
