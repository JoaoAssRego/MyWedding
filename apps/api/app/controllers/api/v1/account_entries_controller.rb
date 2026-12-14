module Api
  module V1
    class AccountEntriesController < BaseController
      def index
        entries = AccountEntry.includes(:statement_line).order(occurred_on: :desc, id: :desc)
        entries = entries.where(account_id: params[:account_id]) if params[:account_id].present?
        page, meta = paginate(entries)

        render_data(page.map { |entry| Serialize.account_entry(entry) }, meta: meta)
      end

      def create
        # The account is looked up, not mass-assigned: Account.find goes through
        # the tenant scope, so an id from another wedding is a plain 404.
        entry = Account.find(params[:account_id]).account_entries.create!(entry_params)
        render_data(Serialize.account_entry(entry), status: :created)
      end

      def update
        entry = AccountEntry.find(params[:id])
        entry.update!(entry_params)
        render_data(Serialize.account_entry(entry))
      end

      def destroy
        AccountEntry.find(params[:id]).destroy!
        head :no_content
      end

      private

      def entry_params
        params.permit(:kind, :amount_cents, :occurred_on, :description)
      end
    end
  end
end
