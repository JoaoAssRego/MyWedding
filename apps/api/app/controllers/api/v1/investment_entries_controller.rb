module Api
  module V1
    class InvestmentEntriesController < BaseController
      def index
        entries = InvestmentEntry.order(occurred_on: :desc, id: :desc)
        entries = entries.where(investment_id: params[:investment_id]) if params[:investment_id].present?
        page, meta = paginate(entries)

        render_data(page.map { |entry| Serialize.investment_entry(entry) }, meta: meta)
      end

      # POST /investment_entries — a deposit or a withdrawal. Unless
      # through_account is false, the money moves between the investment and
      # the cash of its account.
      def create
        entry = ::Investments::Ledger.move!(
          investment: Investment.find(params[:investment_id]),
          kind: params[:kind].to_s,
          amount_cents: params[:amount_cents],
          occurred_on: parse_date_param(:occurred_on),
          description: params[:description],
          through_account: params[:through_account] != false
        )
        render_data(Serialize.investment_entry(entry), status: :created)
      end

      def destroy
        ::Investments::Ledger.remove!(InvestmentEntry.find(params[:id]))
        head :no_content
      end
    end
  end
end
