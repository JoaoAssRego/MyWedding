module Api
  module V1
    class CategoriesController < BaseController
      def index
        render_data(Category.order(Arel.sql("lower(name)")).map { |category| Serialize.category(category) })
      end

      def show
        render_data(Serialize.category(Category.find(params[:id])))
      end

      def create
        category = Category.create!(params.permit(:name))
        render_data(Serialize.category(category), status: :created)
      end

      def update
        category = Category.find(params[:id])
        category.update!(params.permit(:name))
        render_data(Serialize.category(category))
      end

      def destroy
        Category.find(params[:id]).destroy!
        head :no_content
      end
    end
  end
end
