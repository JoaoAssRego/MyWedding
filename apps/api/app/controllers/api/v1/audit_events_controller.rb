module Api
  module V1
    class AuditEventsController < BaseController
      # GET /audit_events?auditable_type=Payment&auditable_id=3&page=2
      def index
        events = AuditEvent.includes(:user).order(created_at: :desc, id: :desc)
        events = events.where(auditable_type: params[:auditable_type]) if params[:auditable_type].present?
        events = events.where(auditable_id: params[:auditable_id]) if params[:auditable_id].present?
        page, meta = paginate(events)

        render_data(page.map { |event| Serialize.audit_event(event) }, meta: meta)
      end
    end
  end
end
