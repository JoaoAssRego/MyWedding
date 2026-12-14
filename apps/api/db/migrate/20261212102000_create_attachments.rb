require_relative "support/tenant_tables"

# A file (signed contract, receipt) stored in S3-compatible storage. The row
# is created before the upload, as "pending", and the browser sends the bytes
# straight to storage with a presigned URL.
class CreateAttachments < ActiveRecord::Migration[8.1]
  include TenantTables

  MAX_BYTES = 25 * 1024 * 1024

  def change
    create_tenant_table :attachments do |t|
      t.bigint :contract_id
      t.bigint :payment_id
      t.references :uploaded_by, foreign_key: { to_table: :users }
      t.text :storage_key, null: false
      t.text :filename, null: false
      t.text :content_type, null: false
      t.bigint :byte_size, null: false
      t.text :status, null: false, default: "pending"
      t.index :storage_key, unique: true
      t.check_constraint "num_nonnulls(contract_id, payment_id) = 1", name: "attachments_single_owner"
      t.check_constraint "status IN ('pending', 'uploaded')", name: "attachments_status_check"
      t.check_constraint "byte_size BETWEEN 1 AND #{MAX_BYTES}", name: "attachments_byte_size_check"
      t.check_constraint "btrim(filename) <> ''", name: "attachments_filename_present"
    end
    add_tenant_foreign_key :attachments, :contracts, column: :contract_id
    add_tenant_foreign_key :attachments, :payments, column: :payment_id
  end
end
