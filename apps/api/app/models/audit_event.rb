# One line of the audit log. Append-only: the model refuses to change a saved
# row, and a database trigger refuses it for everyone else.
class AuditEvent < ApplicationRecord
  include TenantScoped

  belongs_to :user, optional: true

  validates :action, inclusion: { in: %w[create update destroy] }
  validates :auditable_type, :auditable_id, presence: true

  def readonly? = persisted?
end
