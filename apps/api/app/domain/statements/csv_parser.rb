# frozen_string_literal: true

require "csv"

module Statements
  # Reads a bank statement exported as CSV. Banks do not agree on a layout, so
  # the columns are found by header name: a date, a description and either one
  # signed amount column or a credit/debit pair. Separator (";" or ",") and
  # date format (dd/mm/yyyy or yyyy-mm-dd) are detected.
  module CsvParser
    DATE_HEADERS = %w[data date dataLancamento datalancamento data_lancamento].freeze
    DESCRIPTION_HEADERS = %w[descricao descrição historico histórico description memo lancamento lançamento
      detalhes titulo título].freeze
    AMOUNT_HEADERS = %w[valor amount quantia valorrs].freeze
    CREDIT_HEADERS = %w[credito crédito entrada credit].freeze
    DEBIT_HEADERS = %w[debito débito saida saída debit].freeze
    ID_HEADERS = %w[id identificador documento doc fitid].freeze

    def self.parse(content)
      text = content.to_s.delete_prefix("\uFEFF")
      rows = CSV.parse(text, col_sep: separator(text), headers: true, skip_blanks: true, liberal_parsing: true)
      columns = map_columns(rows.headers.compact)

      lines = rows.filter_map { |row| build_line(row, columns) }
      Parsed.new(lines: lines, ledger_balance_cents: nil, ledger_balance_on: nil)
    rescue CSV::MalformedCSVError => error
      raise ParseError, "CSV inválido: #{error.message}"
    end

    def self.separator(text)
      header = text.lines.first.to_s
      header.count(";") > header.count(",") ? ";" : ","
    end
    private_class_method :separator

    def self.map_columns(headers)
      find = ->(names) { headers.find { |header| names.include?(normalize(header)) } }
      columns = {
        date: find.call(DATE_HEADERS.map { |name| normalize(name) }),
        description: find.call(DESCRIPTION_HEADERS.map { |name| normalize(name) }),
        amount: find.call(AMOUNT_HEADERS.map { |name| normalize(name) }),
        credit: find.call(CREDIT_HEADERS.map { |name| normalize(name) }),
        debit: find.call(DEBIT_HEADERS.map { |name| normalize(name) }),
        id: find.call(ID_HEADERS.map { |name| normalize(name) })
      }
      raise ParseError, "O CSV precisa de uma coluna de data (\"Data\")" unless columns[:date]
      unless columns[:amount] || columns[:credit] || columns[:debit]
        raise ParseError, "O CSV precisa de uma coluna de valor (\"Valor\", ou \"Crédito\" e \"Débito\")"
      end

      columns
    end
    private_class_method :map_columns

    # "Descrição " and "descricao" are the same header.
    def self.normalize(header)
      header.to_s.unicode_normalize(:nfd).gsub(/\p{Mn}/, "").downcase.gsub(/[^a-z0-9]/, "")
    end
    private_class_method :normalize

    def self.build_line(row, columns)
      date_text = row[columns[:date]].to_s.strip
      return nil if date_text.empty?

      amount_cents = amount_of(row, columns)
      return nil if amount_cents.nil? || amount_cents.zero?

      description = columns[:description] && row[columns[:description]].to_s.strip
      external_id = columns[:id] && row[columns[:id]].to_s.strip
      Line.new(
        posted_on: parse_date(date_text),
        amount_cents: amount_cents,
        description: description.to_s.empty? ? nil : description,
        external_id: external_id.to_s.empty? ? nil : external_id
      )
    end
    private_class_method :build_line

    def self.amount_of(row, columns)
      if columns[:amount]
        text = row[columns[:amount]].to_s.strip
        return text.empty? ? nil : Amount.parse(text)
      end

      credit = columns[:credit] && row[columns[:credit]].to_s.strip
      debit = columns[:debit] && row[columns[:debit]].to_s.strip
      return Amount.parse(credit).abs unless credit.to_s.empty?
      return -Amount.parse(debit).abs unless debit.to_s.empty?

      nil
    end
    private_class_method :amount_of

    def self.parse_date(text)
      if (match = text.match(%r{\A(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})}))
        Date.new(match[3].to_i, match[2].to_i, match[1].to_i)
      elsif (match = text.match(/\A(\d{4})-(\d{2})-(\d{2})/))
        Date.new(match[1].to_i, match[2].to_i, match[3].to_i)
      else
        raise ParseError, "Data inválida no CSV: #{text.inspect}"
      end
    rescue Date::Error
      raise ParseError, "Data inválida no CSV: #{text.inspect}"
    end
    private_class_method :parse_date
  end
end
