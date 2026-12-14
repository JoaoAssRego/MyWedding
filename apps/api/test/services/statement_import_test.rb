require "test_helper"

class StatementImportTest < ActiveSupport::TestCase
  OFX = <<~OFX
    <OFX><BANKTRANLIST>
    <STMTTRN><TRNTYPE>DEBIT<DTPOSTED>20261105<TRNAMT>-1000.00<FITID>A1<MEMO>PIX CASARAO</STMTTRN>
    <STMTTRN><TRNTYPE>CREDIT<DTPOSTED>20261110<TRNAMT>3500.00<FITID>A2<MEMO>APORTE</STMTTRN>
    </BANKTRANLIST>
    <LEDGERBAL><BALAMT>8000.00<DTASOF>20261130</LEDGERBAL></OFX>
  OFX

  setup do
    @wedding, @owner = create_wedding
  end

  def import(account, content: OFX, filename: "extrato.ofx")
    Statements::Import.call(account: account, filename: filename, content: content, user: @owner)
  end

  test "imports the lines of an OFX file" do
    in_wedding(@wedding) do
      result = import(create_account)
      statement_import = result.statement_import

      assert_equal "ofx", statement_import.file_format
      assert_equal 2, statement_import.lines_count
      assert_equal [ -1_000_00, 3_500_00 ], statement_import.statement_lines.order(:posted_on).map(&:amount_cents)
      assert_equal Date.new(2026, 11, 5), statement_import.period_start
      assert_equal Date.new(2026, 11, 10), statement_import.period_end
    end
  end

  test "the closing balance of the file becomes a balance snapshot" do
    in_wedding(@wedding) do
      account = create_account
      result = import(account)

      assert result.snapshot_created
      assert_equal 8_000_00, account.balance_snapshots.find_by!(observed_on: Date.new(2026, 11, 30)).balance_cents
    end
  end

  test "importing the same file twice is refused instead of duplicating" do
    in_wedding(@wedding) do
      account = create_account
      import(account)

      error = assert_raises(ApplicationError) { import(account) }
      assert_equal "statement_already_imported", error.code
      assert_equal 2, StatementLine.count
    end
  end

  test "a file that overlaps a previous one brings only the new lines" do
    in_wedding(@wedding) do
      account = create_account
      import(account)
      overlapping = OFX.sub("</BANKTRANLIST>",
        "<STMTTRN><DTPOSTED>20261112<TRNAMT>-50.00<FITID>A3<MEMO>FLORES</STMTTRN></BANKTRANLIST>")
      statement_import = import(account, content: overlapping).statement_import

      assert_equal 1, statement_import.lines_count
      assert_equal 2, statement_import.duplicates_count
      assert_equal 3, StatementLine.count
    end
  end

  test "two identical lines on the same day, without bank ids, are both kept" do
    in_wedding(@wedding) do
      csv = "Data;Descrição;Valor\n05/11/2026;Café;-8,00\n05/11/2026;Café;-8,00\n"
      statement_import = import(create_account, content: csv, filename: "extrato.csv").statement_import

      assert_equal "csv", statement_import.file_format
      assert_equal 2, statement_import.lines_count
    end
  end

  test "a file in Windows-1252 is read with its accents" do
    in_wedding(@wedding) do
      csv = "Data;Descrição;Valor\n05/11/2026;Decoração;-10,00\n".encode("Windows-1252").b
      statement_import = import(create_account, content: csv, filename: "extrato.csv").statement_import

      assert_equal "Decoração", statement_import.statement_lines.first.description
    end
  end

  test "an unreadable file is refused with a message and nothing is saved" do
    in_wedding(@wedding) do
      error = assert_raises(ApplicationError) { import(create_account, content: "nada aqui", filename: "x.csv") }

      assert_equal "invalid_statement", error.code
      assert_equal 0, StatementImport.count
    end
  end
end
