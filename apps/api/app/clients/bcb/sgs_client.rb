require "net/http"

module Bcb
  # Reads the CDI from the Central Bank's time series service (SGS).
  # Series 12 is the CDI in percent per business day.
  #
  #   GET https://api.bcb.gov.br/dados/serie/bcdata.sgs.12/dados
  #       ?formato=json&dataInicial=01/12/2026&dataFinal=12/12/2026
  #   -> [ { "data": "01/12/2026", "valor": "0.055131" }, ... ]
  class SgsClient
    BASE_URL = "https://api.bcb.gov.br/dados/serie/bcdata.sgs.12/dados".freeze
    TIMEOUT = 10

    # http: anything that answers call(uri) with the response body. The
    # default does a real request; tests pass a lambda.
    def initialize(http: nil)
      @http = http || method(:get)
    end

    # [ { date: Date, daily_rate_percent: BigDecimal }, ... ]
    def daily_rates(from:, to:)
      uri = URI(BASE_URL)
      uri.query = URI.encode_www_form(
        formato: "json", dataInicial: from.strftime("%d/%m/%Y"), dataFinal: to.strftime("%d/%m/%Y")
      )
      rows = JSON.parse(@http.call(uri))
      raise Error, "Unexpected response from the Central Bank" unless rows.is_a?(Array)

      rows.map do |row|
        { date: Date.strptime(row.fetch("data"), "%d/%m/%Y"), daily_rate_percent: BigDecimal(row.fetch("valor")) }
      end
    rescue JSON::ParserError, KeyError, ArgumentError, Date::Error => error
      raise Error, "Could not read the Central Bank response: #{error.message}"
    end

    private

    def get(uri)
      response = Net::HTTP.start(uri.host, uri.port, use_ssl: true, open_timeout: TIMEOUT, read_timeout: TIMEOUT) do |http|
        http.get(uri.request_uri, "Accept" => "application/json")
      end
      # The service answers 404 when the range has no business day in it.
      return "[]" if response.is_a?(Net::HTTPNotFound)
      raise Error, "Central Bank answered #{response.code}" unless response.is_a?(Net::HTTPSuccess)

      response.body
    rescue SocketError, Timeout::Error, SystemCallError, OpenSSL::SSL::SSLError => error
      raise Error, "Could not reach the Central Bank: #{error.message}"
    end
  end
end
