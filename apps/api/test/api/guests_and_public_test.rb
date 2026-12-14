require "test_helper"

class GuestsAndPublicTest < ActionDispatch::IntegrationTest
  setup do
    @wedding, @owner = create_wedding(
      name: "Ana & Bruno", wedding_date: Date.new(2027, 10, 9), public_enabled: true,
      public_headline: "Vamos casar!", venue_name: "Casarão do Paraíso"
    )
    @guest = in_wedding(@wedding) { Guest.create!(name: "Família Tanaka", party_size: 4, notes: "mesa 3") }
  end

  # --- guest list (authenticated) --------------------------------------------

  test "the couple manages the guest list" do
    sign_in @owner
    api_post "/guests", name: "Tia Helena", party_size: 2, group_name: "Família"
    assert_response :created
    assert_match(/\A[A-Z2-9]{6}\z/, data["invite_code"])
    id = data["id"]

    api_patch "/guests/#{id}", rsvp_status: "confirmed", confirmed_count: 2
    assert_response :ok
    assert_not_nil data["responded_at"]

    api_patch "/guests/#{id}", confirmed_count: 3
    assert_response :unprocessable_content
    assert_equal [ "não pode passar do tamanho do convite" ], error["fields"]["confirmed_count"]

    api_get "/guests", rsvp_status: "confirmed"
    assert_equal [ "Tia Helena" ], data.map { |guest| guest["name"] }

    api_get "/dashboard"
    assert_equal({ "invitations" => 2, "invited_people" => 6, "confirmed_people" => 2, "pending" => 1,
      "confirmed" => 1, "declined" => 0 }, data["guests"])
  end

  # --- public page (no session) ----------------------------------------------

  test "the public page shows only what the couple chose to publish" do
    api_get "/public/weddings/ana-bruno"

    assert_response :ok
    assert_equal %w[ceremony_at headline message name slug venue_address venue_name wedding_date], data.keys.sort
    assert_equal "Vamos casar!", data["headline"]
  end

  test "a wedding with the public page switched off does not exist for the public" do
    @wedding.update!(public_enabled: false)

    api_get "/public/weddings/ana-bruno"
    assert_response :not_found
    api_post "/public/weddings/ana-bruno/rsvp", code: @guest.invite_code, status: "confirmed"
    assert_response :not_found
  end

  test "a guest finds their invitation with the code, in any letter case, and sees no private note" do
    api_get "/public/weddings/ana-bruno/guests/#{@guest.invite_code.downcase}"

    assert_response :ok
    assert_equal %w[confirmed_count message name party_size rsvp_status], data.keys.sort
    assert_equal "Família Tanaka", data["name"]
  end

  test "a wrong code is a 404" do
    api_get "/public/weddings/ana-bruno/guests/ZZZZZZ"

    assert_response :not_found
  end

  test "a guest confirms for part of the invitation and leaves a message" do
    api_post "/public/weddings/ana-bruno/rsvp", code: @guest.invite_code, status: "confirmed", confirmed_count: 3,
      message: "Estaremos lá!"

    assert_response :ok
    assert_equal [ "confirmed", 3, "Estaremos lá!" ], data.values_at("rsvp_status", "confirmed_count", "message")
  end

  test "a guest cannot confirm more people than invited" do
    api_post "/public/weddings/ana-bruno/rsvp", code: @guest.invite_code, status: "confirmed", confirmed_count: 5

    assert_response :unprocessable_content
    in_wedding(@wedding) { assert_equal "pending", @guest.reload.rsvp_status }
  end

  test "declining works and an unknown answer is refused" do
    api_post "/public/weddings/ana-bruno/rsvp", code: @guest.invite_code, status: "declined"
    assert_equal [ "declined", 0 ], data.values_at("rsvp_status", "confirmed_count")

    api_post "/public/weddings/ana-bruno/rsvp", code: @guest.invite_code, status: "talvez"
    assert_response :unprocessable_content
  end

  test "an invite code of another wedding does not work on this page" do
    other, = create_wedding(name: "Carla & Davi", public_enabled: true)
    foreign = in_wedding(other) { Guest.create!(name: "Convidado da Carla") }

    api_post "/public/weddings/ana-bruno/rsvp", code: foreign.invite_code, status: "confirmed"
    assert_response :not_found
    in_wedding(other) { assert_equal "pending", foreign.reload.rsvp_status }
  end

  test "the public endpoints give no access to anything else" do
    api_get "/guests"
    assert_response :unauthorized
  end
end
