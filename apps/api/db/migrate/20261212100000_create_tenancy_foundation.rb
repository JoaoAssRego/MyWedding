class CreateTenancyFoundation < ActiveRecord::Migration[8.1]
  def change
    reversible do |dir|
      dir.up do
        # The tenant of the current transaction. The application sets it with
        # set_config('app.current_wedding_id', ..., true) — see Tenant.with.
        # Unset or empty means "no tenant": every policy compares against NULL
        # and no row matches.
        execute <<~SQL
          CREATE FUNCTION current_wedding_id() RETURNS bigint
          LANGUAGE sql STABLE
          AS $$ SELECT NULLIF(current_setting('app.current_wedding_id', true), '')::bigint $$;
        SQL
      end
      dir.down { execute "DROP FUNCTION current_wedding_id()" }
    end

    create_table :users do |t|
      t.text :email, null: false
      t.text :name, null: false
      t.text :password_digest, null: false
      t.timestamps

      t.index :email, unique: true
      t.check_constraint "email = lower(email)", name: "users_email_lowercase"
      t.check_constraint "btrim(name) <> ''", name: "users_name_present"
    end

    create_table :weddings do |t|
      t.text :name, null: false
      t.text :slug, null: false
      t.date :wedding_date
      t.integer :alert_days_ahead, null: false, default: 7
      # Fallback yearly CDI rate in basis points (1415 = 14.15% a year), used
      # when the Central Bank series is not available.
      t.integer :manual_cdi_annual_bps
      t.boolean :public_enabled, null: false, default: false
      t.text :public_headline
      t.text :public_message
      t.text :venue_name
      t.text :venue_address
      t.datetime :ceremony_at
      t.timestamps

      t.index :slug, unique: true
      t.check_constraint "btrim(name) <> ''", name: "weddings_name_present"
      t.check_constraint "slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'", name: "weddings_slug_format"
      t.check_constraint "alert_days_ahead BETWEEN 1 AND 60", name: "weddings_alert_days_ahead_range"
      t.check_constraint "manual_cdi_annual_bps IS NULL OR manual_cdi_annual_bps BETWEEN 0 AND 10000",
        name: "weddings_manual_cdi_range"
    end

    create_table :memberships do |t|
      t.references :user, null: false, foreign_key: { on_delete: :cascade }
      t.references :wedding, null: false, foreign_key: { on_delete: :cascade }
      t.text :role, null: false, default: "member"
      t.boolean :notify_due_digest, null: false, default: true
      t.timestamps

      t.index %i[user_id wedding_id], unique: true
      t.check_constraint "role IN ('owner', 'member')", name: "memberships_role_check"
    end

    create_table :sessions do |t|
      t.references :user, null: false, foreign_key: { on_delete: :cascade }
      # The tenant of this session. It is read from here and nowhere else.
      t.references :wedding, foreign_key: { on_delete: :nullify }
      t.text :token_digest, null: false
      t.datetime :expires_at, null: false
      t.text :user_agent
      t.text :ip_address
      t.timestamps

      t.index :token_digest, unique: true
      t.index :expires_at
    end

    create_table :invitations do |t|
      t.references :wedding, null: false, foreign_key: { on_delete: :cascade }
      t.references :invited_by, null: false, foreign_key: { to_table: :users }
      t.text :email, null: false
      t.text :role, null: false, default: "member"
      t.text :token_digest, null: false
      t.datetime :expires_at, null: false
      t.datetime :accepted_at
      t.timestamps

      t.index :token_digest, unique: true
      t.index %i[wedding_id email], unique: true, where: "accepted_at IS NULL",
        name: "index_invitations_pending_per_email"
      t.check_constraint "email = lower(email)", name: "invitations_email_lowercase"
      t.check_constraint "role IN ('owner', 'member')", name: "invitations_role_check"
    end
  end
end
