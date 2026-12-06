# frozen_string_literal: true

require "test_helper"
require "uri"

# HTTP behaviour of the Contract API.
class ContractsControllerTest < ActionDispatch::IntegrationTest
  test "requisition contracts returns contracts" do
    get "/contracts"
    contracts = response.parsed_body

    assert_response :ok
    assert_equal 2, contracts.size
    assert_equal expected_contracts(contracts(:photographer)), contracts[0]
    assert_equal expected_contracts(contracts(:salon)), contracts[1]
  end

  test "creates a contract and returns its location" do
    assert_difference "Contract.count", 1 do
      post "/contracts",
        params: {
          contract: {
            vendor: "Gauss",
            total_cents: 390000,
            installment_count: 20
          }
        },
        as: :json
    end

    assert_response :created
    created_contract = Contract.find(response.parsed_body.fetch("id"))
    assert_equal expected_contract_summary(created_contract), response.parsed_body

    location = response.headers.fetch("Location")
    get URI.parse(location).request_uri

    assert_response :ok
    assert_equal expected_contract_summary(created_contract), response.parsed_body
  end

  test "invalid contract returns errors without creating a record" do
    assert_no_difference "Contract.count" do
      post "/contracts",
        params: {
          contract: {
            vendor: "",
            total_cents: -1,
            installment_count: 0
          }
        },
        as: :json
    end

    assert_response :unprocessable_content
    assert_equal %w[installment_count total_cents vendor],
      response.parsed_body.fetch("errors").keys.sort
  end

  test "ignores an id in the request body" do
    assert_difference "Contract.count", 1 do
      post "/contracts",
        params: {
          contract: {
            id: 999,
            vendor: "Gauss",
            total_cents: 390000,
            installment_count: 20
          }
        },
        as: :json
    end

    assert_response :created
    assert_not_equal 999, response.parsed_body.fetch("id")
  end

  test "empty JSON body returns bad request" do
    post "/contracts", params: {}, as: :json

    assert_response :bad_request
  end

  test "unsupported collection method returns allowed methods" do
    delete "/contracts"

    assert_response :method_not_allowed
    assert_equal "GET, POST", response.headers["Allow"]
  end

  test "unsupported specific contract method returns allowed methods" do
    delete "/contracts/#{contracts(:photographer).id}"

    assert_response :method_not_allowed
    assert_equal "GET", response.headers["Allow"]
  end

  test "requisition contracts specific" do
    photographer = contracts(:photographer)
    get "/contracts/#{photographer.id}"
    contracts = response.parsed_body

    assert_equal 200, response.status
    assert_equal photographer.id, contracts["id"]
    assert_equal "Gauss", contracts["vendor"]
    assert_equal 20, contracts["installment_count"]

    total_cents = contracts["installments"].sum do |installment|
      Integer(installment["amount_cents"])
    end
    assert_equal 390000, total_cents
  end

  test "requisition contracts nonexistent specific" do
    get "/contracts/99"

    assert_equal 404, response.status
  end

  test "requisition contracts nonexistent endpoint" do
    get "/contracts/1/x"

    assert_equal 404, response.status
  end

  test "access nonexistent contract" do
    get "/contracts/0#{contracts(:salon).id}"

    assert_equal 404, response.status
  end

  test "endpoint nonexistent" do
    get "/nonexistent"

    assert_equal 404, response.status
  end

  test "endpoint and method nonexistent" do
    post "/nonexistent"

    assert_equal 404, response.status
  end

  private

  def expected_contract_summary(contract)
    {
      "id" => contract.id,
      "vendor" => contract.vendor,
      "total_cents" => contract.total.cents,
      "installment_count" => contract.installment_count,
      "installments" => contract.installments.map do |installment|
        {
          "number" => installment.number,
          "amount_cents" => installment.amount.cents
        }
      end
    }
  end

  def expected_contracts(contract)
    {
      "id" => contract.id,
      "vendor" => contract.vendor,
      "total_cents" => contract.total.cents,
      "installment_count" => contract.installment_count
    }
  end
end
