module Api
  module V1
    # One month of a bill, addressed by the month itself: there is nothing to
    # create first, every month of a bill already exists by rule.
    class BillOccurrencesController < BaseController
      # PUT /bills/:bill_id/occurrences/2027-01
      #   { amount_cents:, paid_on: (or null), account_id: (or null) }
      def update
        bill = Bill.find(params[:bill_id])
        # The account is looked up, not mass-assigned: Account.find goes through
        # the tenant scope, so an id from another wedding is a plain 404.
        account = Account.find(params[:account_id]) if params[:account_id].present?
        ::Bills::Occurrences.set!(
          bill: bill, month: month, amount_cents: params[:amount_cents],
          paid_on: parse_date_param(:paid_on), account: account
        )
        head :no_content
      end

      # DELETE /bills/:bill_id/occurrences/2027-01 — back to the rule.
      def destroy
        ::Bills::Occurrences.reset!(bill: Bill.find(params[:bill_id]), month: month)
        head :no_content
      end

      private

      def month
        parse_month_param(:month)
      end
    end
  end
end
