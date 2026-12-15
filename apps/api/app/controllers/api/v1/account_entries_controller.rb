module Api
  module V1
    class AccountEntriesController < BaseController
      def index
        entries = AccountEntry.includes(:statement_line, :investment_entry, :bill_occurrence)
          .order(occurred_on: :desc, id: :desc)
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
        entry = standalone_entry
        entry.update!(entry_params)
        render_data(Serialize.account_entry(entry))
      end

      def destroy
        standalone_entry.destroy!
        head :no_content
      end

      private

      # The cash side of an investment movement or of a bill payment is
      # changed where it was made: editing it here would leave the two sides
      # telling different stories.
      def standalone_entry
        entry = AccountEntry.find(params[:id])
        message = {
          "investment" => "Esta movimentação veio de um investimento. Desfaçam o aporte ou o resgate no investimento.",
          "bill" => "Esta movimentação é o pagamento de uma despesa do mês. Desfaçam o pagamento no controle mensal."
        }[entry.origin]
        raise ApplicationError.new(:managed_entry, message, status: :conflict) if message

        entry
      end

      def entry_params
        params.permit(:kind, :amount_cents, :occurred_on, :description)
      end
    end
  end
end
