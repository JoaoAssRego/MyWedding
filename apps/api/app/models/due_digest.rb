# Marks that the due date digest of a day was sent for a wedding, so the daily
# job can run twice without e-mailing twice.
class DueDigest < ApplicationRecord
  include TenantScoped

  validates :sent_on, presence: true, uniqueness: { scope: :wedding_id }
end
