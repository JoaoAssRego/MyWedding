# frozen_string_literal: true

module Statements
  # Reads an amount written by a bank into signed cents, without ever passing
  # through a Float. Accepts "1.234,56", "-1234.56", "R$ 1.234,56", "(50,00)",
  # "1234" and a trailing "D"/"C" marker ("150,00 D").
  module Amount
    def self.parse(text)
      raw = text.to_s.strip
      raise ParseError, "Valor vazio" if raw.empty?

      negative = raw.start_with?("-") || raw.end_with?("-") || raw.match?(/\A\(.*\)\z/) || raw.match?(/\bD\z/i)
      digits = raw.gsub(/[^\d.,]/, "")
      raise ParseError, "Valor inválido: #{text.inspect}" unless digits.match?(/\d/)

      whole, fraction = split_decimal(digits)
      cents = (whole.to_i * 100) + fraction.ljust(2, "0").to_i
      negative ? -cents : cents
    end

    # The decimal separator is the last "." or "," followed by one or two
    # digits at the end; every other separator is a thousands mark.
    def self.split_decimal(digits)
      match = digits.match(/\A(.*)[.,](\d{1,2})\z/)
      return [ digits.gsub(/[.,]/, ""), "" ] unless match

      [ match[1].gsub(/[.,]/, ""), match[2] ]
    end
    private_class_method :split_decimal
  end
end
