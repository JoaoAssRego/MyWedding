class StatementImport < ApplicationRecord
  include TenantScoped
  include Auditable

  FORMATS = %w[ofx csv].freeze

  belongs_to :account
  belongs_to :imported_by, class_name: "User", optional: true
  has_many :statement_lines, dependent: :destroy

  validates :filename, presence: true, length: { maximum: 200 }
  validates :file_format, inclusion: { in: FORMATS }

  def audit_summary = filename
end
