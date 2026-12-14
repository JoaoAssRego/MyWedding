# frozen_string_literal: true

require "test_helper"

module Statements
  class CsvParserTest < Minitest::Test
    def test_semicolon_file_with_brazilian_dates_and_amounts
      csv = "Data;Descrição;Valor\n05/01/2027;PIX Casarão;-1.750,00\n10/01/2027;Aporte;3.500,00\n"
      lines = CsvParser.parse(csv).lines

      assert_equal [
        Line.new(posted_on: Date.new(2027, 1, 5), amount_cents: -1_750_00, description: "PIX Casarão", external_id: nil),
        Line.new(posted_on: Date.new(2027, 1, 10), amount_cents: 3_500_00, description: "Aporte", external_id: nil)
      ], lines
    end

    def test_comma_file_with_iso_dates_and_an_id_column
      csv = "date,description,amount,id\n2027-01-05,Flowers,-89.90,tx-1\n"

      assert_equal [ Line.new(posted_on: Date.new(2027, 1, 5), amount_cents: -89_90, description: "Flowers",
        external_id: "tx-1") ], CsvParser.parse(csv).lines
    end

    def test_separate_credit_and_debit_columns
      csv = "Data;Histórico;Crédito;Débito\n05/01/2027;Depósito;500,00;\n06/01/2027;Boleto;;120,50\n"

      assert_equal [ 500_00, -120_50 ], CsvParser.parse(csv).lines.map(&:amount_cents)
    end

    def test_skips_blank_lines_and_zero_amounts
      csv = "Data;Descrição;Valor\n\n05/01/2027;Saldo anterior;0,00\n06/01/2027;Compra;-10,00\n"

      assert_equal [ -10_00 ], CsvParser.parse(csv).lines.map(&:amount_cents)
    end

    def test_a_byte_order_mark_does_not_hide_the_first_header
      csv = "\uFEFFData;Descrição;Valor\n05/01/2027;Compra;-10,00\n"

      assert_equal 1, CsvParser.parse(csv).lines.size
    end

    def test_refuses_a_file_without_a_date_column
      error = assert_raises(ParseError) { CsvParser.parse("Descrição;Valor\nCompra;-10,00\n") }
      assert_match "coluna de data", error.message
    end

    def test_refuses_a_file_without_an_amount_column
      error = assert_raises(ParseError) { CsvParser.parse("Data;Descrição\n05/01/2027;Compra\n") }
      assert_match "coluna de valor", error.message
    end

    def test_refuses_an_impossible_date
      error = assert_raises(ParseError) { CsvParser.parse("Data;Valor\n31/02/2027;-10,00\n") }
      assert_match "Data inválida", error.message
    end
  end
end
