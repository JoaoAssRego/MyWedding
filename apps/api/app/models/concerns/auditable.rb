# Writes an AuditEvent for every create, update and destroy of the model, in
# the same transaction as the change itself: either both happen or neither.
module Auditable
  extend ActiveSupport::Concern

  IGNORED_ATTRIBUTES = %w[id wedding_id created_at updated_at].freeze

  included do
    after_create { record_audit_event("create", audit_snapshot) }
    after_update do
      changes = saved_changes.except(*IGNORED_ATTRIBUTES)
      record_audit_event("update", changes) if changes.any?
    end
    after_destroy { record_audit_event("destroy", audit_snapshot) }
  end

  # A short label for the log ("Buffet Gauss", "Parcela 3"). Models override it.
  def audit_summary
    try(:name) || try(:description) || "#{model_name.human} ##{id}"
  end

  private

  def audit_snapshot
    attributes.except(*IGNORED_ATTRIBUTES).compact
  end

  def record_audit_event(action, changeset)
    AuditEvent.create!(
      wedding_id: wedding_id,
      user: Current.user,
      action: action,
      auditable_type: self.class.name,
      auditable_id: id,
      summary: audit_summary.to_s.truncate(200),
      changeset: changeset,
      request_id: Current.request_id,
      created_at: Time.current
    )
  end
end
