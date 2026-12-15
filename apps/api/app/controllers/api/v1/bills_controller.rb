module Api
  module V1
    class BillsController < BaseController
      def index
        render_data(Bill.order(Arel.sql("lower(description)"), :id).map { |bill| Serialize.bill(bill) })
      end

      def show
        render_data(Serialize.bill(Bill.find(params[:id])))
      end

      def create
        render_data(Serialize.bill(Bill.create!(bill_params)), status: :created)
      end

      def update
        bill = Bill.find(params[:id])
        bill.update!(bill_params)
        render_data(Serialize.bill(bill))
      end

      # Takes the bill's months with it. The withdrawals its payments made on
      # an account stay: that money did leave the account.
      def destroy
        Bill.find(params[:id]).destroy!
        head :no_content
      end

      private

      def bill_params
        params.permit(:description, :category, :amount_cents, :recurrence, :first_due_on, :ends_on, :notes)
      end
    end
  end
end
