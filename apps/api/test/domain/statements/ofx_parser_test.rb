# frozen_string_literal: true

require "test_helper"

module Statements
  class OfxParserTest < Minitest::Test
    # OFX 1.x as Brazilian banks export it: SGML, no closing tags on values.
    SGML = <<~OFX
      OFXHEADER:100
      DATA:OFXSGML
      VERSION:102
      CHARSET:1252

      <OFX>
      <BANKMSGSRSV1><STMTTRNRS><STMTRS>
      <CURDEF>BRL
      <BANKTRANLIST>
      <DTSTART>20270101
      <DTEND>20270131
      <STMTTRN>
      <TRNTYPE>DEBIT
      <DTPOSTED>20270105120000[-3:BRT]
      <TRNAMT>-1750.00
      <FITID>202701050001
      <MEMO>PIX ENVIADO CASARAO DO PARAISO
      </STMTTRN>
      <STMTTRN>
      <TRNTYPE>CREDIT
      <DTPOSTED>20270110
      <TRNAMT>3500.00
      <FITID>202701100002
      <NAME>TED RECEBIDA
      <MEMO>APORTE
      </STMTTRN>
      </BANKTRANLIST>
      <LEDGERBAL>
      <BALAMT>12345.67
      <DTASOF>20270131
      </LEDGERBAL>
      </STMTRS></STMTTRNRS></BANKMSGSRSV1>
      </OFX>
    OFX

    XML = <<~OFX
      <?xml version="1.0" encoding="UTF-8"?>
      <?OFX OFXHEADER="200" VERSION="211"?>
      <OFX><BANKMSGSRSV1><STMTTRNRS><STMTRS><BANKTRANLIST>
      <STMTTRN><TRNTYPE>DEBIT</TRNTYPE><DTPOSTED>20270203</DTPOSTED><TRNAMT>-89.90</TRNAMT><FITID>abc</FITID><MEMO>FLORES</MEMO></STMTTRN>
      </BANKTRANLIST></STMTRS></STMTTRNRS></BANKMSGSRSV1></OFX>
    OFX

    def test_reads_the_transactions_of_an_sgml_file
      lines = OfxParser.parse(SGML).lines

      assert_equal 2, lines.size
      assert_equal Line.new(posted_on: Date.new(2027, 1, 5), amount_cents: -1_750_00,
        description: "PIX ENVIADO CASARAO DO PARAISO", external_id: "202701050001"), lines.first
    end

    def test_joins_name_and_memo
      assert_equal "TED RECEBIDA - APORTE", OfxParser.parse(SGML).lines.last.description
    end

    def test_reads_the_closing_balance
      parsed = OfxParser.parse(SGML)

      assert_equal 12_345_67, parsed.ledger_balance_cents
      assert_equal Date.new(2027, 1, 31), parsed.ledger_balance_on
    end

    def test_reads_an_xml_file
      parsed = OfxParser.parse(XML)

      assert_equal [ Line.new(posted_on: Date.new(2027, 2, 3), amount_cents: -89_90, description: "FLORES",
        external_id: "abc") ], parsed.lines
      assert_nil parsed.ledger_balance_cents
    end

    def test_refuses_a_file_that_is_not_ofx
      error = assert_raises(ParseError) { OfxParser.parse("data;valor\n01/01/2027;10,00") }
      assert_equal "O arquivo não parece ser um OFX", error.message
    end

    def test_refuses_a_transaction_without_amount
      error = assert_raises(ParseError) { OfxParser.parse("<OFX><STMTTRN><DTPOSTED>20270101</STMTTRN></OFX>") }
      assert_equal "Lançamento sem valor (TRNAMT)", error.message
    end
  end
end
