module Api
  module V1
    class BudgetLinesController < BaseController
      def index
        lines = BudgetLine.order(:category_id, :id)
        lines = lines.where(category_id: params[:category_id]) if params[:category_id].present?
        render_data(lines.map { |line| Serialize.budget_line(line) })
      end

      def create
        line = BudgetLine.create!(params.permit(:category_id, :description, :planned_cents))
        render_data(Serialize.budget_line(line), status: :created)
      end

      def update
        line = BudgetLine.find(params[:id])
        line.update!(params.permit(:category_id, :description, :planned_cents))
        render_data(Serialize.budget_line(line))
      end

      def destroy
        BudgetLine.find(params[:id]).destroy!
        head :no_content
      end
    end
  end
end
