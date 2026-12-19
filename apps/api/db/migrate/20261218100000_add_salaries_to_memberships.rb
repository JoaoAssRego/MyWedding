# What the couple earns, person by person (docs/adr/0013).
#
# Each person who administers the wedding records their own monthly salary on
# their membership. The single income of the wedding stays, renamed: it is now
# the "other income" (rent, freelance work) added to the salaries. Its value
# is kept as it was.
class AddSalariesToMemberships < ActiveRecord::Migration[8.1]
  def change
    add_column :memberships, :monthly_salary_cents, :bigint
    add_check_constraint :memberships, "monthly_salary_cents IS NULL OR monthly_salary_cents >= 0",
      name: "memberships_monthly_salary_check"
    # Only who administers the wedding (the couple) brings a salary into it.
    add_check_constraint :memberships, "role = 'owner' OR monthly_salary_cents IS NULL",
      name: "memberships_salary_only_for_owners"

    # Constraint out, column renamed, constraint back under the new name: the
    # old name would keep saying "monthly income" about something else.
    remove_check_constraint :weddings, "monthly_income_cents IS NULL OR monthly_income_cents >= 0",
      name: "weddings_monthly_income_check"
    rename_column :weddings, :monthly_income_cents, :other_income_cents
    add_check_constraint :weddings, "other_income_cents IS NULL OR other_income_cents >= 0",
      name: "weddings_other_income_check"
  end
end
