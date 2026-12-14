module Statements
  # Imports a bank statement file into an account: parses it, drops the lines
  # that were already imported and stores the rest, ready for reconciliation.
  module Import
    Result = Data.define(:statement_import, :snapshot_created)

    def self.call(account:, filename:, content:, user:)
      text = to_utf8(content)
      file_format = detect_format(filename, text)
      parsed = file_format == "ofx" ? OfxParser.parse(text) : CsvParser.parse(text)
      raise ApplicationError.new(:empty_statement, "Nenhum lançamento encontrado no arquivo.") if parsed.lines.empty?

      rows = with_fingerprints(parsed.lines)
      known = StatementLine.where(account_id: account.id, fingerprint: rows.map(&:last)).pluck(:fingerprint).to_set
      fresh = rows.reject { |(_line, fingerprint)| known.include?(fingerprint) }
      if fresh.empty?
        raise ApplicationError.new(:statement_already_imported,
          "Todos os lançamentos deste arquivo já foram importados.", status: :conflict)
      end

      ApplicationRecord.transaction(requires_new: true) do
        statement_import = create_import(account, filename, file_format, parsed, fresh, rows.size - fresh.size, user)
        Result.new(statement_import: statement_import, snapshot_created: record_snapshot(account, parsed))
      end
    rescue ParseError => error
      raise ApplicationError.new(:invalid_statement, error.message)
    end

    def self.create_import(account, filename, file_format, parsed, fresh, duplicates, user)
      dates = parsed.lines.map(&:posted_on)
      statement_import = StatementImport.create!(
        account: account, imported_by: user, filename: File.basename(filename.to_s).truncate(200),
        file_format: file_format, period_start: dates.min, period_end: dates.max,
        ledger_balance_cents: parsed.ledger_balance_cents, ledger_balance_on: parsed.ledger_balance_on,
        lines_count: fresh.size, duplicates_count: duplicates
      )
      fresh.each do |(line, fingerprint)|
        statement_import.statement_lines.create!(
          account: account, posted_on: line.posted_on, amount_cents: line.amount_cents,
          description: line.description&.truncate(300), external_id: line.external_id, fingerprint: fingerprint
        )
      end
      statement_import
    end
    private_class_method :create_import

    # Bank files in Brazil are often Windows-1252. A file that is not valid
    # UTF-8 is read as 1252, where every byte is a character.
    def self.to_utf8(content)
      text = content.to_s.dup.force_encoding(Encoding::UTF_8)
      return text if text.valid_encoding?

      text.force_encoding(Encoding::Windows_1252).encode(Encoding::UTF_8, invalid: :replace, undef: :replace)
    end
    private_class_method :to_utf8

    def self.detect_format(filename, text)
      return "ofx" if filename.to_s.match?(/\.(ofx|qfx)\z/i) || text.match?(/<OFX>/i)

      "csv"
    end
    private_class_method :detect_format

    # The identity of a line inside its account. With a bank id (FITID) the id
    # decides. Without one, two identical lines on the same day are told apart
    # by their position among the identical ones, so the second coffee of the
    # day is not mistaken for a duplicate of the first.
    def self.with_fingerprints(lines)
      seen = Hash.new(0)
      lines.map do |line|
        base = [ line.posted_on.iso8601, line.amount_cents, line.description.to_s.downcase.squish ]
        identity = line.external_id ? [ "id", line.external_id, *base.first(2) ] : [ "pos", *base, seen[base] += 1 ]
        [ line, OpenSSL::Digest::SHA256.hexdigest(identity.join("|")) ]
      end
    end
    private_class_method :with_fingerprints

    # The closing balance in the file is a fact from the bank: it becomes a
    # balance snapshot, unless that day already has one.
    def self.record_snapshot(account, parsed)
      balance = parsed.ledger_balance_cents
      date = parsed.ledger_balance_on
      return false if balance.nil? || date.nil? || date > Date.current
      return false if account.balance_snapshots.exists?(observed_on: date)

      account.balance_snapshots.create!(observed_on: date, balance_cents: balance, note: "Saldo do extrato importado")
      true
    end
    private_class_method :record_snapshot
  end
end
