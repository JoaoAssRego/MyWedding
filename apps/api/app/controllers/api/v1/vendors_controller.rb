module Api
  module V1
    class VendorsController < BaseController
      def index
        vendors = Vendor.includes(:category).order(Arel.sql("lower(vendors.name)"))
        render_data(vendors.map { |vendor| Serialize.vendor(vendor) })
      end

      def show
        render_data(Serialize.vendor(Vendor.find(params[:id])))
      end

      def create
        vendor = Vendor.create!(vendor_params)
        render_data(Serialize.vendor(vendor), status: :created)
      end

      def update
        vendor = Vendor.find(params[:id])
        vendor.update!(vendor_params)
        render_data(Serialize.vendor(vendor))
      end

      def destroy
        Vendor.find(params[:id]).destroy!
        head :no_content
      end

      private

      def vendor_params
        params.permit(:name, :category_id, :contact_name, :phone, :email, :document, :notes, :quoted_cents)
      end
    end
  end
end
