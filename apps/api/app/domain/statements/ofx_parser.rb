# frozen_string_literal: true

module Statements
  # Reads the transactions of an OFX bank statement. Works on both flavours
  # found in Brazilian banks: OFX 1.x (SGML, tags without a closing pair) and
  # OFX 2.x (XML). Only what reconciliation needs is read: date, amount, memo
  # and the bank's transaction id (FITID), plus the closing balance.
  module OfxParser
    def self.parse(content)
      text = content.to_s
      raise ParseError, "O arquivo não parece ser um OFX" unless text.match?(/<OFX>/i)

      lines = text.scan(%r{<STMTTRN>(.*?)(?=</STMTTRN>|<STMTTRN>|</BANKTRANLIST>|\z)}mi).map do |(block)|
        build_line(block)
      end
      balance_block = text[%r{<LEDGERBAL>(.*?)(?=</LEDGERBAL>|<AVAILBAL>|</STMTRS>|\z)}mi, 1]

      Parsed.new(
        lines: lines,
        ledger_balance_cents: balance_block && tag(balance_block, "BALAMT")&.then { |value| Amount.parse(value) },
        ledger_balance_on: balance_block && tag(balance_block, "DTASOF")&.then { |value| parse_date(value) }
      )
    end

    def self.build_line(block)
      amount = tag(block, "TRNAMT") or raise ParseError, "Lançamento sem valor (TRNAMT)"
      date = tag(block, "DTPOSTED") or raise ParseError, "Lançamento sem data (DTPOSTED)"
      description = [ tag(block, "NAME"), tag(block, "MEMO") ].compact.uniq.join(" - ")

      Line.new(
        posted_on: parse_date(date),
        amount_cents: Amount.parse(amount),
        description: description.empty? ? nil : description,
        external_id: tag(block, "FITID")
      )
    end
    private_class_method :build_line

    # The value of a tag: everything up to the next tag or the end of the line.
    def self.tag(block, name)
      value = block[/<#{name}>([^<\r\n]*)/i, 1]&.strip
      value.nil? || value.empty? ? nil : value
    end
    private_class_method :tag

    # OFX dates are YYYYMMDD, optionally followed by the time and a time zone
    # ("20270115120000[-3:BRT]"). The bank's calendar day is what matters.
    def self.parse_date(value)
      match = value.match(/\A(\d{4})(\d{2})(\d{2})/) or raise ParseError, "Data inválida no OFX: #{value.inspect}"
      Date.new(match[1].to_i, match[2].to_i, match[3].to_i)
    rescue Date::Error
      raise ParseError, "Data inválida no OFX: #{value.inspect}"
    end
    private_class_method :parse_date
  end
end
