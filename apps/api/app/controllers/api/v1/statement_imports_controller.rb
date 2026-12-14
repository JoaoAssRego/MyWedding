module Api
  module V1
    class StatementImportsController < BaseController
      MAX_FILE_BYTES = 5.megabytes

      def index
        imports = StatementImport.includes(:account).order(created_at: :desc, id: :desc).limit(MAX_PER_PAGE).to_a
        pending = StatementLine.unresolved.where(statement_import_id: imports.map(&:id))
          .group(:statement_import_id).count

        render_data(imports.map do |statement_import|
          Serialize.statement_import(statement_import, pending_count: pending.fetch(statement_import.id, 0))
        end)
      end

      def show
        render_import(StatementImport.find(params[:id]))
      end

      # POST /statement_imports (multipart/form-data: account_id, file)
      def create
        file = params[:file]
        unless file.respond_to?(:read)
          raise ApplicationError.new(:file_missing, "Envie o arquivo do extrato (OFX ou CSV).", status: :bad_request)
        end
        if file.size > MAX_FILE_BYTES
          raise ApplicationError.new(:file_too_large, "O arquivo passa de 5 MB.", status: :content_too_large)
        end

        result = Statements::Import.call(
          account: Account.find(params[:account_id]), filename: file.original_filename,
          content: file.read, user: Current.user
        )
        render_import(result.statement_import, status: :created, snapshot_created: result.snapshot_created)
      end

      # Removes the import and its lines. Payments and entries that were
      # matched stay; they just stop being reconciled.
      def destroy
        StatementImport.find(params[:id]).destroy!
        head :no_content
      end

      def auto_match
        statement_import = StatementImport.find(params[:id])
        matched = Statements::Reconcile.auto_match!(statement_import.statement_lines.unresolved.order(:posted_on, :id))
        render_import(statement_import, matched_count: matched)
      end

      private

      def render_import(statement_import, status: :ok, **extra)
        pending = statement_import.statement_lines.unresolved.count
        render_data(Serialize.statement_import(statement_import, pending_count: pending).merge(extra), status: status)
      end
    end
  end
end
