Rails.application.routes.draw do
  # Reveal health status on /up that returns 200 if the app boots with no exceptions, otherwise 500.
  # Can be used by load balancers and uptime monitors to verify that the app is live.
  get "up" => "rails/health#show", as: :rails_health_check

  # Module 5 of the course: the first hand-made endpoint, kept as it was.
  get "health" => "health#health", as: :contract_health_check
  match "health", via: :all, to: "health#method_not_allowed"

  namespace :api do
    # The daily jobs, for a scheduler that calls URLs (Api::CronController).
    get "cron/:task", to: "cron#run"

    namespace :v1 do
      # Accounts and access
      post "signup", to: "registrations#create"
      resource :session, only: %i[show create destroy] do
        put :wedding, action: :switch_wedding
      end
      resource :profile, only: :update
      resource :wedding, only: %i[show update]
      resources :weddings, only: :create
      resources :members, only: %i[index update destroy]
      resources :invitations, only: %i[index create destroy]
      get "invitations/by_token/:token", to: "invitation_acceptances#show"
      post "invitations/by_token/:token/accept", to: "invitation_acceptances#create"

      # Core finance
      resources :categories
      resources :budget_lines, only: %i[index create update destroy]
      resources :vendors
      resources :contracts do
        put :installments, on: :member, action: :reschedule
      end
      resources :installments, only: %i[index show update]
      resources :payments
      resources :accounts
      resources :account_entries, only: %i[index create update destroy]
      resources :balance_snapshots, only: %i[index create update destroy]
      resources :investments do
        post :value, on: :member, action: :set_value
      end
      resources :investment_entries, only: %i[index create destroy]

      # The month outside the wedding
      resources :bills
      # One month of a bill, addressed by the month: bills/7/occurrences/2027-01
      with_options constraints: { month: /\d{4}-\d{2}/ } do
        put "bills/:bill_id/occurrences/:month", to: "bill_occurrences#update"
        delete "bills/:bill_id/occurrences/:month", to: "bill_occurrences#destroy"
      end

      # Reports
      get "reports/budget", to: "reports#budget"
      get "reports/cash_flow", to: "reports#cash_flow"
      get "reports/monthly", to: "reports#monthly"
      get "dashboard", to: "reports#dashboard"
      get "alerts", to: "reports#alerts"
      get "cdi", to: "reports#cdi"

      # Attachments, audit log, bank statements
      resources :attachments, only: %i[index create destroy] do
        member do
          post :complete
          get :download
        end
      end
      resources :audit_events, only: :index
      resources :statement_imports, only: %i[index show create destroy] do
        post :auto_match, on: :member
      end
      resources :statement_lines, only: :index do
        member do
          post :match
          post :unmatch
          post :ignore
          post :create_entry
          post :create_payment
          post :pay_bill
        end
      end

      # Guests and the public area
      resources :guests
      namespace :public do
        get "weddings/:slug", to: "weddings#show"
        get "weddings/:slug/guests/:code", to: "weddings#guest"
        post "weddings/:slug/rsvp", to: "weddings#rsvp"
      end
    end
  end
end
