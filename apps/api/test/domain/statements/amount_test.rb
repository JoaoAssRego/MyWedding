# frozen_string_literal: true

require "test_helper"

module Statements
  class AmountTest < Minitest::Test
    def test_brazilian_format_with_thousands_and_decimals
      assert_equal 1_234_56, Amount.parse("1.234,56")
    end

    def test_dot_as_decimal_separator
      assert_equal(-1_234_56, Amount.parse("-1234.56"))
    end

    def test_currency_symbol_and_spaces_are_ignored
      assert_equal 1_234_56, Amount.parse("R$ 1.234,56")
    end

    def test_no_decimals_means_whole_units
      assert_equal 1_234_00, Amount.parse("1234")
      assert_equal 1_234_00, Amount.parse("1.234")
    end

    def test_one_decimal_digit
      assert_equal 1_50, Amount.parse("1,5")
    end

    def test_negative_written_with_parentheses_trailing_minus_or_a_debit_marker
      assert_equal(-50_00, Amount.parse("(50,00)"))
      assert_equal(-50_00, Amount.parse("50,00-"))
      assert_equal(-50_00, Amount.parse("50,00 D"))
      assert_equal 50_00, Amount.parse("50,00 C")
    end

    def test_a_value_that_floats_get_wrong_is_exact
      # 0.1 + 0.2 in cents: 10 + 20 = 30, never 30.000000000000004.
      assert_equal 30, Amount.parse("0,10") + Amount.parse("0,20")
    end

    def test_garbage_is_refused
      error = assert_raises(ParseError) { Amount.parse("abc") }
      assert_match "Valor inválido", error.message
      assert_raises(ParseError) { Amount.parse("  ") }
    end
  end
end
