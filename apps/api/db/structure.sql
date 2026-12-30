SET statement_timeout = 0;
SET lock_timeout = 0;
SET idle_in_transaction_session_timeout = 0;
SET transaction_timeout = 0;
SET client_encoding = 'UTF8';
SET standard_conforming_strings = on;
SELECT pg_catalog.set_config('search_path', '', false);
SET check_function_bodies = false;
SET xmloption = content;
SET client_min_messages = warning;
SET row_security = off;

--
-- Name: current_wedding_id(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.current_wedding_id() RETURNS bigint
    LANGUAGE sql STABLE
    AS $$ SELECT NULLIF(current_setting('app.current_wedding_id', true), '')::bigint $$;


--
-- Name: enforce_allocation_limits(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.enforce_allocation_limits() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
DECLARE
  target_payment_ids bigint[];
  target_installment_ids bigint[];
  offending record;
BEGIN
  IF TG_TABLE_NAME = 'payment_allocations' THEN
    target_payment_ids := ARRAY[NEW.payment_id];
    target_installment_ids := ARRAY[NEW.installment_id];
  ELSIF TG_TABLE_NAME = 'payments' THEN
    target_payment_ids := ARRAY[NEW.id];
    target_installment_ids := ARRAY[]::bigint[];
  ELSE
    target_payment_ids := ARRAY[]::bigint[];
    target_installment_ids := ARRAY[NEW.id];
  END IF;

  PERFORM 1 FROM payments WHERE id = ANY(target_payment_ids) FOR UPDATE;
  PERFORM 1 FROM installments WHERE id = ANY(target_installment_ids) FOR UPDATE;

  SELECT p.id, p.amount_cents, SUM(a.amount_cents) AS allocated INTO offending
  FROM payments p JOIN payment_allocations a ON a.payment_id = p.id
  WHERE p.id = ANY(target_payment_ids)
  GROUP BY p.id, p.amount_cents
  HAVING SUM(a.amount_cents) > p.amount_cents;
  IF FOUND THEN
    RAISE EXCEPTION 'allocations (%) exceed the amount (%) of payment %',
      offending.allocated, offending.amount_cents, offending.id
      USING ERRCODE = 'check_violation', CONSTRAINT = 'allocations_within_payment';
  END IF;

  SELECT i.id, i.amount_cents, SUM(a.amount_cents) AS allocated INTO offending
  FROM installments i JOIN payment_allocations a ON a.installment_id = i.id
  WHERE i.id = ANY(target_installment_ids)
  GROUP BY i.id, i.amount_cents
  HAVING SUM(a.amount_cents) > i.amount_cents;
  IF FOUND THEN
    RAISE EXCEPTION 'allocations (%) exceed the amount (%) of installment %',
      offending.allocated, offending.amount_cents, offending.id
      USING ERRCODE = 'check_violation', CONSTRAINT = 'allocations_within_installment';
  END IF;

  RETURN NULL;
END
$$;


--
-- Name: forbid_audit_event_changes(); Type: FUNCTION; Schema: public; Owner: -
--

CREATE FUNCTION public.forbid_audit_event_changes() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
BEGIN
  RAISE EXCEPTION 'audit_events is append-only'
    USING ERRCODE = 'check_violation', CONSTRAINT = 'audit_events_append_only';
END
$$;


SET default_tablespace = '';

SET default_table_access_method = heap;

--
-- Name: account_entries; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.account_entries (
    id bigint NOT NULL,
    wedding_id bigint NOT NULL,
    account_id bigint NOT NULL,
    kind text NOT NULL,
    amount_cents bigint NOT NULL,
    occurred_on date NOT NULL,
    description text,
    created_at timestamp(6) without time zone NOT NULL,
    updated_at timestamp(6) without time zone NOT NULL,
    CONSTRAINT account_entries_amount_cents_check CHECK ((amount_cents > 0)),
    CONSTRAINT account_entries_kind_check CHECK ((kind = ANY (ARRAY['deposit'::text, 'withdrawal'::text])))
);

ALTER TABLE ONLY public.account_entries FORCE ROW LEVEL SECURITY;


--
-- Name: account_entries_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.account_entries_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: account_entries_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.account_entries_id_seq OWNED BY public.account_entries.id;


--
-- Name: accounts; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.accounts (
    id bigint NOT NULL,
    wedding_id bigint NOT NULL,
    name text NOT NULL,
    kind text DEFAULT 'savings'::text NOT NULL,
    institution text,
    archived_at timestamp(6) without time zone,
    created_at timestamp(6) without time zone NOT NULL,
    updated_at timestamp(6) without time zone NOT NULL,
    CONSTRAINT accounts_kind_check CHECK ((kind = ANY (ARRAY['checking'::text, 'savings'::text, 'brokerage'::text, 'cash'::text]))),
    CONSTRAINT accounts_name_present CHECK ((btrim(name) <> ''::text))
);

ALTER TABLE ONLY public.accounts FORCE ROW LEVEL SECURITY;


--
-- Name: accounts_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.accounts_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: accounts_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.accounts_id_seq OWNED BY public.accounts.id;


--
-- Name: ar_internal_metadata; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.ar_internal_metadata (
    key character varying NOT NULL,
    value character varying,
    created_at timestamp(6) without time zone NOT NULL,
    updated_at timestamp(6) without time zone NOT NULL
);


--
-- Name: attachments; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.attachments (
    id bigint NOT NULL,
    wedding_id bigint NOT NULL,
    contract_id bigint,
    payment_id bigint,
    uploaded_by_id bigint,
    storage_key text NOT NULL,
    filename text NOT NULL,
    content_type text NOT NULL,
    byte_size bigint NOT NULL,
    status text DEFAULT 'pending'::text NOT NULL,
    created_at timestamp(6) without time zone NOT NULL,
    updated_at timestamp(6) without time zone NOT NULL,
    CONSTRAINT attachments_byte_size_check CHECK (((byte_size >= 1) AND (byte_size <= 26214400))),
    CONSTRAINT attachments_filename_present CHECK ((btrim(filename) <> ''::text)),
    CONSTRAINT attachments_single_owner CHECK ((num_nonnulls(contract_id, payment_id) = 1)),
    CONSTRAINT attachments_status_check CHECK ((status = ANY (ARRAY['pending'::text, 'uploaded'::text])))
);

ALTER TABLE ONLY public.attachments FORCE ROW LEVEL SECURITY;


--
-- Name: attachments_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.attachments_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: attachments_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.attachments_id_seq OWNED BY public.attachments.id;


--
-- Name: audit_events; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.audit_events (
    id bigint NOT NULL,
    wedding_id bigint NOT NULL,
    user_id bigint,
    action text NOT NULL,
    auditable_type text NOT NULL,
    auditable_id bigint NOT NULL,
    summary text,
    changeset jsonb DEFAULT '{}'::jsonb NOT NULL,
    request_id text,
    created_at timestamp(6) without time zone NOT NULL,
    CONSTRAINT audit_events_action_check CHECK ((action = ANY (ARRAY['create'::text, 'update'::text, 'destroy'::text])))
);

ALTER TABLE ONLY public.audit_events FORCE ROW LEVEL SECURITY;


--
-- Name: audit_events_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.audit_events_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: audit_events_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.audit_events_id_seq OWNED BY public.audit_events.id;


--
-- Name: balance_snapshots; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.balance_snapshots (
    id bigint NOT NULL,
    wedding_id bigint NOT NULL,
    account_id bigint NOT NULL,
    observed_on date NOT NULL,
    balance_cents bigint NOT NULL,
    note text,
    created_at timestamp(6) without time zone NOT NULL,
    updated_at timestamp(6) without time zone NOT NULL
);

ALTER TABLE ONLY public.balance_snapshots FORCE ROW LEVEL SECURITY;


--
-- Name: balance_snapshots_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.balance_snapshots_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: balance_snapshots_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.balance_snapshots_id_seq OWNED BY public.balance_snapshots.id;


--
-- Name: bill_occurrences; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.bill_occurrences (
    id bigint NOT NULL,
    wedding_id bigint NOT NULL,
    bill_id bigint NOT NULL,
    month date NOT NULL,
    amount_cents bigint NOT NULL,
    paid_on date,
    account_entry_id bigint,
    created_at timestamp(6) without time zone NOT NULL,
    updated_at timestamp(6) without time zone NOT NULL,
    CONSTRAINT bill_occurrences_amount_cents_check CHECK ((amount_cents >= 0)),
    CONSTRAINT bill_occurrences_entry_needs_payment CHECK (((account_entry_id IS NULL) OR (paid_on IS NOT NULL))),
    CONSTRAINT bill_occurrences_month_is_first_day CHECK ((EXTRACT(day FROM month) = (1)::numeric))
);

ALTER TABLE ONLY public.bill_occurrences FORCE ROW LEVEL SECURITY;


--
-- Name: bill_occurrences_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.bill_occurrences_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: bill_occurrences_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.bill_occurrences_id_seq OWNED BY public.bill_occurrences.id;


--
-- Name: bills; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.bills (
    id bigint NOT NULL,
    wedding_id bigint NOT NULL,
    description text NOT NULL,
    category text DEFAULT 'other'::text NOT NULL,
    amount_cents bigint NOT NULL,
    recurrence text DEFAULT 'monthly'::text NOT NULL,
    first_due_on date NOT NULL,
    ends_on date,
    notes text,
    created_at timestamp(6) without time zone NOT NULL,
    updated_at timestamp(6) without time zone NOT NULL,
    CONSTRAINT bills_amount_cents_check CHECK ((amount_cents > 0)),
    CONSTRAINT bills_category_check CHECK ((category = ANY (ARRAY['housing'::text, 'utilities'::text, 'food'::text, 'transport'::text, 'health'::text, 'education'::text, 'subscriptions'::text, 'card'::text, 'debt'::text, 'leisure'::text, 'personal'::text, 'other'::text]))),
    CONSTRAINT bills_description_present CHECK ((btrim(description) <> ''::text)),
    CONSTRAINT bills_ends_after_it_starts CHECK (((ends_on IS NULL) OR (ends_on >= first_due_on))),
    CONSTRAINT bills_recurrence_check CHECK ((recurrence = ANY (ARRAY['once'::text, 'monthly'::text, 'yearly'::text])))
);

ALTER TABLE ONLY public.bills FORCE ROW LEVEL SECURITY;


--
-- Name: bills_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.bills_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: bills_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.bills_id_seq OWNED BY public.bills.id;


--
-- Name: budget_lines; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.budget_lines (
    id bigint NOT NULL,
    wedding_id bigint NOT NULL,
    category_id bigint NOT NULL,
    description text NOT NULL,
    planned_cents bigint NOT NULL,
    created_at timestamp(6) without time zone NOT NULL,
    updated_at timestamp(6) without time zone NOT NULL,
    CONSTRAINT budget_lines_description_present CHECK ((btrim(description) <> ''::text)),
    CONSTRAINT budget_lines_planned_cents_check CHECK ((planned_cents >= 0))
);

ALTER TABLE ONLY public.budget_lines FORCE ROW LEVEL SECURITY;


--
-- Name: budget_lines_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.budget_lines_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: budget_lines_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.budget_lines_id_seq OWNED BY public.budget_lines.id;


--
-- Name: categories; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.categories (
    id bigint NOT NULL,
    wedding_id bigint NOT NULL,
    name text NOT NULL,
    created_at timestamp(6) without time zone NOT NULL,
    updated_at timestamp(6) without time zone NOT NULL,
    CONSTRAINT categories_name_present CHECK ((btrim(name) <> ''::text))
);

ALTER TABLE ONLY public.categories FORCE ROW LEVEL SECURITY;


--
-- Name: categories_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.categories_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: categories_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.categories_id_seq OWNED BY public.categories.id;


--
-- Name: cdi_rates; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.cdi_rates (
    id bigint NOT NULL,
    date date NOT NULL,
    daily_rate_percent numeric(12,8) NOT NULL,
    created_at timestamp(6) without time zone NOT NULL,
    updated_at timestamp(6) without time zone NOT NULL,
    CONSTRAINT cdi_rates_daily_rate_range CHECK (((daily_rate_percent >= (0)::numeric) AND (daily_rate_percent < (1)::numeric)))
);


--
-- Name: cdi_rates_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.cdi_rates_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: cdi_rates_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.cdi_rates_id_seq OWNED BY public.cdi_rates.id;


--
-- Name: contracts; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.contracts (
    id bigint NOT NULL,
    wedding_id bigint NOT NULL,
    vendor_id bigint NOT NULL,
    category_id bigint NOT NULL,
    description text NOT NULL,
    total_cents bigint NOT NULL,
    signed_on date,
    notes text,
    created_at timestamp(6) without time zone NOT NULL,
    updated_at timestamp(6) without time zone NOT NULL,
    CONSTRAINT contracts_description_present CHECK ((btrim(description) <> ''::text)),
    CONSTRAINT contracts_total_cents_check CHECK ((total_cents > 0))
);

ALTER TABLE ONLY public.contracts FORCE ROW LEVEL SECURITY;


--
-- Name: contracts_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.contracts_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: contracts_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.contracts_id_seq OWNED BY public.contracts.id;


--
-- Name: due_digests; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.due_digests (
    id bigint NOT NULL,
    wedding_id bigint NOT NULL,
    sent_on date NOT NULL,
    installments_count integer DEFAULT 0 NOT NULL,
    recipients_count integer DEFAULT 0 NOT NULL,
    created_at timestamp(6) without time zone NOT NULL,
    updated_at timestamp(6) without time zone NOT NULL
);

ALTER TABLE ONLY public.due_digests FORCE ROW LEVEL SECURITY;


--
-- Name: due_digests_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.due_digests_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: due_digests_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.due_digests_id_seq OWNED BY public.due_digests.id;


--
-- Name: guests; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.guests (
    id bigint NOT NULL,
    wedding_id bigint NOT NULL,
    name text NOT NULL,
    email text,
    phone text,
    group_name text,
    party_size integer DEFAULT 1 NOT NULL,
    rsvp_status text DEFAULT 'pending'::text NOT NULL,
    confirmed_count integer,
    invite_code text NOT NULL,
    message text,
    notes text,
    responded_at timestamp(6) without time zone,
    created_at timestamp(6) without time zone NOT NULL,
    updated_at timestamp(6) without time zone NOT NULL,
    CONSTRAINT guests_confirmed_count_check CHECK (((confirmed_count IS NULL) OR ((confirmed_count >= 0) AND (confirmed_count <= party_size)))),
    CONSTRAINT guests_name_present CHECK ((btrim(name) <> ''::text)),
    CONSTRAINT guests_party_size_check CHECK (((party_size >= 1) AND (party_size <= 20))),
    CONSTRAINT guests_rsvp_status_check CHECK ((rsvp_status = ANY (ARRAY['pending'::text, 'confirmed'::text, 'declined'::text])))
);

ALTER TABLE ONLY public.guests FORCE ROW LEVEL SECURITY;


--
-- Name: guests_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.guests_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: guests_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.guests_id_seq OWNED BY public.guests.id;


--
-- Name: installments; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.installments (
    id bigint NOT NULL,
    wedding_id bigint NOT NULL,
    contract_id bigint NOT NULL,
    number integer NOT NULL,
    amount_cents bigint NOT NULL,
    due_on date NOT NULL,
    created_at timestamp(6) without time zone NOT NULL,
    updated_at timestamp(6) without time zone NOT NULL,
    CONSTRAINT installments_amount_cents_check CHECK ((amount_cents > 0)),
    CONSTRAINT installments_number_check CHECK ((number >= 1))
);

ALTER TABLE ONLY public.installments FORCE ROW LEVEL SECURITY;


--
-- Name: installments_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.installments_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: installments_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.installments_id_seq OWNED BY public.installments.id;


--
-- Name: investment_entries; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.investment_entries (
    id bigint NOT NULL,
    wedding_id bigint NOT NULL,
    investment_id bigint NOT NULL,
    kind text NOT NULL,
    amount_cents bigint NOT NULL,
    occurred_on date NOT NULL,
    description text,
    account_entry_id bigint,
    created_at timestamp(6) without time zone NOT NULL,
    updated_at timestamp(6) without time zone NOT NULL,
    CONSTRAINT investment_entries_amount_cents_check CHECK (
CASE
    WHEN (kind = 'yield'::text) THEN (amount_cents <> 0)
    ELSE (amount_cents > 0)
END),
    CONSTRAINT investment_entries_kind_check CHECK ((kind = ANY (ARRAY['deposit'::text, 'withdrawal'::text, 'yield'::text]))),
    CONSTRAINT investment_entries_yield_stays_inside CHECK (((kind <> 'yield'::text) OR (account_entry_id IS NULL)))
);

ALTER TABLE ONLY public.investment_entries FORCE ROW LEVEL SECURITY;


--
-- Name: investment_entries_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.investment_entries_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: investment_entries_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.investment_entries_id_seq OWNED BY public.investment_entries.id;


--
-- Name: investments; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.investments (
    id bigint NOT NULL,
    wedding_id bigint NOT NULL,
    account_id bigint NOT NULL,
    name text NOT NULL,
    kind text DEFAULT 'cdb'::text NOT NULL,
    yield_kind text DEFAULT 'none'::text NOT NULL,
    yield_rate_bps integer DEFAULT 0 NOT NULL,
    monthly_contribution_cents bigint DEFAULT 0 NOT NULL,
    archived_at timestamp(6) without time zone,
    created_at timestamp(6) without time zone NOT NULL,
    updated_at timestamp(6) without time zone NOT NULL,
    CONSTRAINT investments_kind_check CHECK ((kind = ANY (ARRAY['cdb'::text, 'lci_lca'::text, 'treasury'::text, 'fund'::text, 'savings'::text, 'stocks'::text, 'other'::text]))),
    CONSTRAINT investments_monthly_contribution_check CHECK ((monthly_contribution_cents >= 0)),
    CONSTRAINT investments_name_present CHECK ((btrim(name) <> ''::text)),
    CONSTRAINT investments_yield_kind_check CHECK ((yield_kind = ANY (ARRAY['none'::text, 'cdi_percent'::text, 'fixed_annual'::text]))),
    CONSTRAINT investments_yield_rate_bps_check CHECK (((yield_rate_bps >= 0) AND (yield_rate_bps <= 100000)))
);

ALTER TABLE ONLY public.investments FORCE ROW LEVEL SECURITY;


--
-- Name: investments_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.investments_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: investments_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.investments_id_seq OWNED BY public.investments.id;


--
-- Name: invitations; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.invitations (
    id bigint NOT NULL,
    wedding_id bigint NOT NULL,
    invited_by_id bigint NOT NULL,
    email text NOT NULL,
    role text DEFAULT 'member'::text NOT NULL,
    token_digest text NOT NULL,
    expires_at timestamp(6) without time zone NOT NULL,
    accepted_at timestamp(6) without time zone,
    created_at timestamp(6) without time zone NOT NULL,
    updated_at timestamp(6) without time zone NOT NULL,
    CONSTRAINT invitations_email_lowercase CHECK ((email = lower(email))),
    CONSTRAINT invitations_role_check CHECK ((role = ANY (ARRAY['owner'::text, 'member'::text])))
);


--
-- Name: invitations_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.invitations_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: invitations_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.invitations_id_seq OWNED BY public.invitations.id;


--
-- Name: memberships; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.memberships (
    id bigint NOT NULL,
    user_id bigint NOT NULL,
    wedding_id bigint NOT NULL,
    role text DEFAULT 'member'::text NOT NULL,
    notify_due_digest boolean DEFAULT true NOT NULL,
    created_at timestamp(6) without time zone NOT NULL,
    updated_at timestamp(6) without time zone NOT NULL,
    monthly_salary_cents bigint,
    CONSTRAINT memberships_monthly_salary_check CHECK (((monthly_salary_cents IS NULL) OR (monthly_salary_cents >= 0))),
    CONSTRAINT memberships_role_check CHECK ((role = ANY (ARRAY['owner'::text, 'member'::text]))),
    CONSTRAINT memberships_salary_only_for_owners CHECK (((role = 'owner'::text) OR (monthly_salary_cents IS NULL)))
);


--
-- Name: memberships_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.memberships_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: memberships_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.memberships_id_seq OWNED BY public.memberships.id;


--
-- Name: payment_allocations; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.payment_allocations (
    id bigint NOT NULL,
    wedding_id bigint NOT NULL,
    payment_id bigint NOT NULL,
    installment_id bigint NOT NULL,
    amount_cents bigint NOT NULL,
    created_at timestamp(6) without time zone NOT NULL,
    updated_at timestamp(6) without time zone NOT NULL,
    CONSTRAINT payment_allocations_amount_cents_check CHECK ((amount_cents > 0))
);

ALTER TABLE ONLY public.payment_allocations FORCE ROW LEVEL SECURITY;


--
-- Name: payment_allocations_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.payment_allocations_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: payment_allocations_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.payment_allocations_id_seq OWNED BY public.payment_allocations.id;


--
-- Name: payments; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.payments (
    id bigint NOT NULL,
    wedding_id bigint NOT NULL,
    account_id bigint NOT NULL,
    vendor_id bigint,
    category_id bigint,
    paid_on date NOT NULL,
    amount_cents bigint NOT NULL,
    payment_method text DEFAULT 'pix'::text NOT NULL,
    description text,
    notes text,
    created_at timestamp(6) without time zone NOT NULL,
    updated_at timestamp(6) without time zone NOT NULL,
    CONSTRAINT payments_amount_cents_check CHECK ((amount_cents > 0)),
    CONSTRAINT payments_payment_method_check CHECK ((payment_method = ANY (ARRAY['pix'::text, 'boleto'::text, 'card'::text, 'transfer'::text, 'cash'::text, 'other'::text])))
);

ALTER TABLE ONLY public.payments FORCE ROW LEVEL SECURITY;


--
-- Name: payments_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.payments_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: payments_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.payments_id_seq OWNED BY public.payments.id;


--
-- Name: schema_migrations; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.schema_migrations (
    version character varying NOT NULL
);


--
-- Name: sessions; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.sessions (
    id bigint NOT NULL,
    user_id bigint NOT NULL,
    wedding_id bigint,
    token_digest text NOT NULL,
    expires_at timestamp(6) without time zone NOT NULL,
    user_agent text,
    ip_address text,
    created_at timestamp(6) without time zone NOT NULL,
    updated_at timestamp(6) without time zone NOT NULL
);


--
-- Name: sessions_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.sessions_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: sessions_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.sessions_id_seq OWNED BY public.sessions.id;


--
-- Name: solid_queue_batch_executions; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.solid_queue_batch_executions (
    id bigint NOT NULL,
    job_id bigint NOT NULL,
    batch_id bigint NOT NULL,
    created_at timestamp(6) without time zone NOT NULL
);


--
-- Name: solid_queue_batch_executions_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.solid_queue_batch_executions_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: solid_queue_batch_executions_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.solid_queue_batch_executions_id_seq OWNED BY public.solid_queue_batch_executions.id;


--
-- Name: solid_queue_batches; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.solid_queue_batches (
    id bigint NOT NULL,
    active_job_batch_id character varying,
    description character varying,
    on_finish text,
    on_success text,
    on_failure text,
    metadata text,
    total_jobs integer DEFAULT 0 NOT NULL,
    completed_jobs integer DEFAULT 0 NOT NULL,
    failed_jobs integer DEFAULT 0 NOT NULL,
    enqueued_at timestamp(6) without time zone,
    finished_at timestamp(6) without time zone,
    failed_at timestamp(6) without time zone,
    created_at timestamp(6) without time zone NOT NULL,
    updated_at timestamp(6) without time zone NOT NULL
);


--
-- Name: solid_queue_batches_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.solid_queue_batches_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: solid_queue_batches_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.solid_queue_batches_id_seq OWNED BY public.solid_queue_batches.id;


--
-- Name: solid_queue_blocked_executions; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.solid_queue_blocked_executions (
    id bigint NOT NULL,
    job_id bigint NOT NULL,
    queue_name character varying NOT NULL,
    priority integer DEFAULT 0 NOT NULL,
    concurrency_key character varying NOT NULL,
    expires_at timestamp(6) without time zone NOT NULL,
    created_at timestamp(6) without time zone NOT NULL
);


--
-- Name: solid_queue_blocked_executions_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.solid_queue_blocked_executions_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: solid_queue_blocked_executions_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.solid_queue_blocked_executions_id_seq OWNED BY public.solid_queue_blocked_executions.id;


--
-- Name: solid_queue_claimed_executions; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.solid_queue_claimed_executions (
    id bigint NOT NULL,
    job_id bigint NOT NULL,
    process_id bigint,
    created_at timestamp(6) without time zone NOT NULL
);


--
-- Name: solid_queue_claimed_executions_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.solid_queue_claimed_executions_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: solid_queue_claimed_executions_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.solid_queue_claimed_executions_id_seq OWNED BY public.solid_queue_claimed_executions.id;


--
-- Name: solid_queue_failed_executions; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.solid_queue_failed_executions (
    id bigint NOT NULL,
    job_id bigint NOT NULL,
    error text,
    created_at timestamp(6) without time zone NOT NULL
);


--
-- Name: solid_queue_failed_executions_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.solid_queue_failed_executions_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: solid_queue_failed_executions_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.solid_queue_failed_executions_id_seq OWNED BY public.solid_queue_failed_executions.id;


--
-- Name: solid_queue_jobs; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.solid_queue_jobs (
    id bigint NOT NULL,
    queue_name character varying NOT NULL,
    class_name character varying NOT NULL,
    arguments text,
    priority integer DEFAULT 0 NOT NULL,
    active_job_id character varying,
    scheduled_at timestamp(6) without time zone,
    finished_at timestamp(6) without time zone,
    concurrency_key character varying,
    created_at timestamp(6) without time zone NOT NULL,
    updated_at timestamp(6) without time zone NOT NULL,
    batch_id bigint
);


--
-- Name: solid_queue_jobs_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.solid_queue_jobs_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: solid_queue_jobs_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.solid_queue_jobs_id_seq OWNED BY public.solid_queue_jobs.id;


--
-- Name: solid_queue_pauses; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.solid_queue_pauses (
    id bigint NOT NULL,
    queue_name character varying NOT NULL,
    created_at timestamp(6) without time zone NOT NULL
);


--
-- Name: solid_queue_pauses_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.solid_queue_pauses_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: solid_queue_pauses_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.solid_queue_pauses_id_seq OWNED BY public.solid_queue_pauses.id;


--
-- Name: solid_queue_processes; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.solid_queue_processes (
    id bigint NOT NULL,
    kind character varying NOT NULL,
    last_heartbeat_at timestamp(6) without time zone NOT NULL,
    supervisor_id bigint,
    pid integer NOT NULL,
    hostname character varying,
    metadata text,
    created_at timestamp(6) without time zone NOT NULL,
    name character varying NOT NULL
);


--
-- Name: solid_queue_processes_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.solid_queue_processes_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: solid_queue_processes_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.solid_queue_processes_id_seq OWNED BY public.solid_queue_processes.id;


--
-- Name: solid_queue_ready_executions; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.solid_queue_ready_executions (
    id bigint NOT NULL,
    job_id bigint NOT NULL,
    queue_name character varying NOT NULL,
    priority integer DEFAULT 0 NOT NULL,
    created_at timestamp(6) without time zone NOT NULL
);


--
-- Name: solid_queue_ready_executions_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.solid_queue_ready_executions_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: solid_queue_ready_executions_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.solid_queue_ready_executions_id_seq OWNED BY public.solid_queue_ready_executions.id;


--
-- Name: solid_queue_recurring_executions; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.solid_queue_recurring_executions (
    id bigint NOT NULL,
    job_id bigint NOT NULL,
    task_key character varying NOT NULL,
    run_at timestamp(6) without time zone NOT NULL,
    created_at timestamp(6) without time zone NOT NULL
);


--
-- Name: solid_queue_recurring_executions_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.solid_queue_recurring_executions_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: solid_queue_recurring_executions_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.solid_queue_recurring_executions_id_seq OWNED BY public.solid_queue_recurring_executions.id;


--
-- Name: solid_queue_recurring_tasks; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.solid_queue_recurring_tasks (
    id bigint NOT NULL,
    key character varying NOT NULL,
    schedule character varying NOT NULL,
    command character varying(2048),
    class_name character varying,
    arguments text,
    queue_name character varying,
    priority integer DEFAULT 0,
    static boolean DEFAULT true NOT NULL,
    description text,
    created_at timestamp(6) without time zone NOT NULL,
    updated_at timestamp(6) without time zone NOT NULL
);


--
-- Name: solid_queue_recurring_tasks_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.solid_queue_recurring_tasks_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: solid_queue_recurring_tasks_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.solid_queue_recurring_tasks_id_seq OWNED BY public.solid_queue_recurring_tasks.id;


--
-- Name: solid_queue_scheduled_executions; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.solid_queue_scheduled_executions (
    id bigint NOT NULL,
    job_id bigint NOT NULL,
    queue_name character varying NOT NULL,
    priority integer DEFAULT 0 NOT NULL,
    scheduled_at timestamp(6) without time zone NOT NULL,
    created_at timestamp(6) without time zone NOT NULL
);


--
-- Name: solid_queue_scheduled_executions_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.solid_queue_scheduled_executions_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: solid_queue_scheduled_executions_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.solid_queue_scheduled_executions_id_seq OWNED BY public.solid_queue_scheduled_executions.id;


--
-- Name: solid_queue_semaphores; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.solid_queue_semaphores (
    id bigint NOT NULL,
    key character varying NOT NULL,
    value integer DEFAULT 1 NOT NULL,
    expires_at timestamp(6) without time zone NOT NULL,
    created_at timestamp(6) without time zone NOT NULL,
    updated_at timestamp(6) without time zone NOT NULL
);


--
-- Name: solid_queue_semaphores_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.solid_queue_semaphores_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: solid_queue_semaphores_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.solid_queue_semaphores_id_seq OWNED BY public.solid_queue_semaphores.id;


--
-- Name: statement_imports; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.statement_imports (
    id bigint NOT NULL,
    wedding_id bigint NOT NULL,
    account_id bigint NOT NULL,
    imported_by_id bigint,
    filename text NOT NULL,
    file_format text NOT NULL,
    period_start date,
    period_end date,
    ledger_balance_cents bigint,
    ledger_balance_on date,
    lines_count integer DEFAULT 0 NOT NULL,
    duplicates_count integer DEFAULT 0 NOT NULL,
    created_at timestamp(6) without time zone NOT NULL,
    updated_at timestamp(6) without time zone NOT NULL,
    CONSTRAINT statement_imports_file_format_check CHECK ((file_format = ANY (ARRAY['ofx'::text, 'csv'::text])))
);

ALTER TABLE ONLY public.statement_imports FORCE ROW LEVEL SECURITY;


--
-- Name: statement_imports_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.statement_imports_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: statement_imports_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.statement_imports_id_seq OWNED BY public.statement_imports.id;


--
-- Name: statement_lines; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.statement_lines (
    id bigint NOT NULL,
    wedding_id bigint NOT NULL,
    statement_import_id bigint NOT NULL,
    account_id bigint NOT NULL,
    posted_on date NOT NULL,
    amount_cents bigint NOT NULL,
    description text,
    external_id text,
    fingerprint text NOT NULL,
    payment_id bigint,
    account_entry_id bigint,
    ignored_at timestamp(6) without time zone,
    created_at timestamp(6) without time zone NOT NULL,
    updated_at timestamp(6) without time zone NOT NULL,
    CONSTRAINT statement_lines_amount_cents_check CHECK ((amount_cents <> 0)),
    CONSTRAINT statement_lines_single_match CHECK ((num_nonnulls(payment_id, account_entry_id) <= 1))
);

ALTER TABLE ONLY public.statement_lines FORCE ROW LEVEL SECURITY;


--
-- Name: statement_lines_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.statement_lines_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: statement_lines_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.statement_lines_id_seq OWNED BY public.statement_lines.id;


--
-- Name: users; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.users (
    id bigint NOT NULL,
    email text NOT NULL,
    name text NOT NULL,
    password_digest text NOT NULL,
    created_at timestamp(6) without time zone NOT NULL,
    updated_at timestamp(6) without time zone NOT NULL,
    CONSTRAINT users_email_lowercase CHECK ((email = lower(email))),
    CONSTRAINT users_name_present CHECK ((btrim(name) <> ''::text))
);


--
-- Name: users_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.users_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: users_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.users_id_seq OWNED BY public.users.id;


--
-- Name: vendors; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.vendors (
    id bigint NOT NULL,
    wedding_id bigint NOT NULL,
    name text NOT NULL,
    category_id bigint,
    contact_name text,
    phone text,
    email text,
    document text,
    notes text,
    created_at timestamp(6) without time zone NOT NULL,
    updated_at timestamp(6) without time zone NOT NULL,
    quoted_cents bigint,
    CONSTRAINT vendors_name_present CHECK ((btrim(name) <> ''::text)),
    CONSTRAINT vendors_quoted_cents_check CHECK (((quoted_cents IS NULL) OR (quoted_cents > 0)))
);

ALTER TABLE ONLY public.vendors FORCE ROW LEVEL SECURITY;


--
-- Name: vendors_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.vendors_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: vendors_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.vendors_id_seq OWNED BY public.vendors.id;


--
-- Name: weddings; Type: TABLE; Schema: public; Owner: -
--

CREATE TABLE public.weddings (
    id bigint NOT NULL,
    name text NOT NULL,
    slug text NOT NULL,
    wedding_date date,
    alert_days_ahead integer DEFAULT 7 NOT NULL,
    manual_cdi_annual_bps integer,
    public_enabled boolean DEFAULT false NOT NULL,
    public_headline text,
    public_message text,
    venue_name text,
    venue_address text,
    ceremony_at timestamp(6) without time zone,
    created_at timestamp(6) without time zone NOT NULL,
    updated_at timestamp(6) without time zone NOT NULL,
    other_income_cents bigint,
    CONSTRAINT weddings_alert_days_ahead_range CHECK (((alert_days_ahead >= 1) AND (alert_days_ahead <= 60))),
    CONSTRAINT weddings_manual_cdi_range CHECK (((manual_cdi_annual_bps IS NULL) OR ((manual_cdi_annual_bps >= 0) AND (manual_cdi_annual_bps <= 10000)))),
    CONSTRAINT weddings_name_present CHECK ((btrim(name) <> ''::text)),
    CONSTRAINT weddings_other_income_check CHECK (((other_income_cents IS NULL) OR (other_income_cents >= 0))),
    CONSTRAINT weddings_slug_format CHECK ((slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'::text))
);


--
-- Name: weddings_id_seq; Type: SEQUENCE; Schema: public; Owner: -
--

CREATE SEQUENCE public.weddings_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1;


--
-- Name: weddings_id_seq; Type: SEQUENCE OWNED BY; Schema: public; Owner: -
--

ALTER SEQUENCE public.weddings_id_seq OWNED BY public.weddings.id;


--
-- Name: account_entries id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.account_entries ALTER COLUMN id SET DEFAULT nextval('public.account_entries_id_seq'::regclass);


--
-- Name: accounts id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.accounts ALTER COLUMN id SET DEFAULT nextval('public.accounts_id_seq'::regclass);


--
-- Name: attachments id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.attachments ALTER COLUMN id SET DEFAULT nextval('public.attachments_id_seq'::regclass);


--
-- Name: audit_events id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.audit_events ALTER COLUMN id SET DEFAULT nextval('public.audit_events_id_seq'::regclass);


--
-- Name: balance_snapshots id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.balance_snapshots ALTER COLUMN id SET DEFAULT nextval('public.balance_snapshots_id_seq'::regclass);


--
-- Name: bill_occurrences id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.bill_occurrences ALTER COLUMN id SET DEFAULT nextval('public.bill_occurrences_id_seq'::regclass);


--
-- Name: bills id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.bills ALTER COLUMN id SET DEFAULT nextval('public.bills_id_seq'::regclass);


--
-- Name: budget_lines id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.budget_lines ALTER COLUMN id SET DEFAULT nextval('public.budget_lines_id_seq'::regclass);


--
-- Name: categories id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.categories ALTER COLUMN id SET DEFAULT nextval('public.categories_id_seq'::regclass);


--
-- Name: cdi_rates id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.cdi_rates ALTER COLUMN id SET DEFAULT nextval('public.cdi_rates_id_seq'::regclass);


--
-- Name: contracts id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.contracts ALTER COLUMN id SET DEFAULT nextval('public.contracts_id_seq'::regclass);


--
-- Name: due_digests id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.due_digests ALTER COLUMN id SET DEFAULT nextval('public.due_digests_id_seq'::regclass);


--
-- Name: guests id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.guests ALTER COLUMN id SET DEFAULT nextval('public.guests_id_seq'::regclass);


--
-- Name: installments id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.installments ALTER COLUMN id SET DEFAULT nextval('public.installments_id_seq'::regclass);


--
-- Name: investment_entries id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.investment_entries ALTER COLUMN id SET DEFAULT nextval('public.investment_entries_id_seq'::regclass);


--
-- Name: investments id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.investments ALTER COLUMN id SET DEFAULT nextval('public.investments_id_seq'::regclass);


--
-- Name: invitations id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.invitations ALTER COLUMN id SET DEFAULT nextval('public.invitations_id_seq'::regclass);


--
-- Name: memberships id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.memberships ALTER COLUMN id SET DEFAULT nextval('public.memberships_id_seq'::regclass);


--
-- Name: payment_allocations id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.payment_allocations ALTER COLUMN id SET DEFAULT nextval('public.payment_allocations_id_seq'::regclass);


--
-- Name: payments id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.payments ALTER COLUMN id SET DEFAULT nextval('public.payments_id_seq'::regclass);


--
-- Name: sessions id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.sessions ALTER COLUMN id SET DEFAULT nextval('public.sessions_id_seq'::regclass);


--
-- Name: solid_queue_batch_executions id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.solid_queue_batch_executions ALTER COLUMN id SET DEFAULT nextval('public.solid_queue_batch_executions_id_seq'::regclass);


--
-- Name: solid_queue_batches id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.solid_queue_batches ALTER COLUMN id SET DEFAULT nextval('public.solid_queue_batches_id_seq'::regclass);


--
-- Name: solid_queue_blocked_executions id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.solid_queue_blocked_executions ALTER COLUMN id SET DEFAULT nextval('public.solid_queue_blocked_executions_id_seq'::regclass);


--
-- Name: solid_queue_claimed_executions id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.solid_queue_claimed_executions ALTER COLUMN id SET DEFAULT nextval('public.solid_queue_claimed_executions_id_seq'::regclass);


--
-- Name: solid_queue_failed_executions id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.solid_queue_failed_executions ALTER COLUMN id SET DEFAULT nextval('public.solid_queue_failed_executions_id_seq'::regclass);


--
-- Name: solid_queue_jobs id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.solid_queue_jobs ALTER COLUMN id SET DEFAULT nextval('public.solid_queue_jobs_id_seq'::regclass);


--
-- Name: solid_queue_pauses id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.solid_queue_pauses ALTER COLUMN id SET DEFAULT nextval('public.solid_queue_pauses_id_seq'::regclass);


--
-- Name: solid_queue_processes id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.solid_queue_processes ALTER COLUMN id SET DEFAULT nextval('public.solid_queue_processes_id_seq'::regclass);


--
-- Name: solid_queue_ready_executions id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.solid_queue_ready_executions ALTER COLUMN id SET DEFAULT nextval('public.solid_queue_ready_executions_id_seq'::regclass);


--
-- Name: solid_queue_recurring_executions id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.solid_queue_recurring_executions ALTER COLUMN id SET DEFAULT nextval('public.solid_queue_recurring_executions_id_seq'::regclass);


--
-- Name: solid_queue_recurring_tasks id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.solid_queue_recurring_tasks ALTER COLUMN id SET DEFAULT nextval('public.solid_queue_recurring_tasks_id_seq'::regclass);


--
-- Name: solid_queue_scheduled_executions id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.solid_queue_scheduled_executions ALTER COLUMN id SET DEFAULT nextval('public.solid_queue_scheduled_executions_id_seq'::regclass);


--
-- Name: solid_queue_semaphores id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.solid_queue_semaphores ALTER COLUMN id SET DEFAULT nextval('public.solid_queue_semaphores_id_seq'::regclass);


--
-- Name: statement_imports id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.statement_imports ALTER COLUMN id SET DEFAULT nextval('public.statement_imports_id_seq'::regclass);


--
-- Name: statement_lines id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.statement_lines ALTER COLUMN id SET DEFAULT nextval('public.statement_lines_id_seq'::regclass);


--
-- Name: users id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.users ALTER COLUMN id SET DEFAULT nextval('public.users_id_seq'::regclass);


--
-- Name: vendors id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.vendors ALTER COLUMN id SET DEFAULT nextval('public.vendors_id_seq'::regclass);


--
-- Name: weddings id; Type: DEFAULT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.weddings ALTER COLUMN id SET DEFAULT nextval('public.weddings_id_seq'::regclass);


--
-- Name: account_entries account_entries_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.account_entries
    ADD CONSTRAINT account_entries_pkey PRIMARY KEY (id);


--
-- Name: accounts accounts_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.accounts
    ADD CONSTRAINT accounts_pkey PRIMARY KEY (id);


--
-- Name: ar_internal_metadata ar_internal_metadata_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.ar_internal_metadata
    ADD CONSTRAINT ar_internal_metadata_pkey PRIMARY KEY (key);


--
-- Name: attachments attachments_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.attachments
    ADD CONSTRAINT attachments_pkey PRIMARY KEY (id);


--
-- Name: audit_events audit_events_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.audit_events
    ADD CONSTRAINT audit_events_pkey PRIMARY KEY (id);


--
-- Name: balance_snapshots balance_snapshots_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.balance_snapshots
    ADD CONSTRAINT balance_snapshots_pkey PRIMARY KEY (id);


--
-- Name: bill_occurrences bill_occurrences_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.bill_occurrences
    ADD CONSTRAINT bill_occurrences_pkey PRIMARY KEY (id);


--
-- Name: bills bills_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.bills
    ADD CONSTRAINT bills_pkey PRIMARY KEY (id);


--
-- Name: budget_lines budget_lines_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.budget_lines
    ADD CONSTRAINT budget_lines_pkey PRIMARY KEY (id);


--
-- Name: categories categories_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.categories
    ADD CONSTRAINT categories_pkey PRIMARY KEY (id);


--
-- Name: cdi_rates cdi_rates_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.cdi_rates
    ADD CONSTRAINT cdi_rates_pkey PRIMARY KEY (id);


--
-- Name: contracts contracts_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.contracts
    ADD CONSTRAINT contracts_pkey PRIMARY KEY (id);


--
-- Name: due_digests due_digests_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.due_digests
    ADD CONSTRAINT due_digests_pkey PRIMARY KEY (id);


--
-- Name: guests guests_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.guests
    ADD CONSTRAINT guests_pkey PRIMARY KEY (id);


--
-- Name: installments installments_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.installments
    ADD CONSTRAINT installments_pkey PRIMARY KEY (id);


--
-- Name: investment_entries investment_entries_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.investment_entries
    ADD CONSTRAINT investment_entries_pkey PRIMARY KEY (id);


--
-- Name: investments investments_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.investments
    ADD CONSTRAINT investments_pkey PRIMARY KEY (id);


--
-- Name: invitations invitations_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.invitations
    ADD CONSTRAINT invitations_pkey PRIMARY KEY (id);


--
-- Name: memberships memberships_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.memberships
    ADD CONSTRAINT memberships_pkey PRIMARY KEY (id);


--
-- Name: payment_allocations payment_allocations_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.payment_allocations
    ADD CONSTRAINT payment_allocations_pkey PRIMARY KEY (id);


--
-- Name: payments payments_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.payments
    ADD CONSTRAINT payments_pkey PRIMARY KEY (id);


--
-- Name: schema_migrations schema_migrations_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.schema_migrations
    ADD CONSTRAINT schema_migrations_pkey PRIMARY KEY (version);


--
-- Name: sessions sessions_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.sessions
    ADD CONSTRAINT sessions_pkey PRIMARY KEY (id);


--
-- Name: solid_queue_batch_executions solid_queue_batch_executions_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.solid_queue_batch_executions
    ADD CONSTRAINT solid_queue_batch_executions_pkey PRIMARY KEY (id);


--
-- Name: solid_queue_batches solid_queue_batches_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.solid_queue_batches
    ADD CONSTRAINT solid_queue_batches_pkey PRIMARY KEY (id);


--
-- Name: solid_queue_blocked_executions solid_queue_blocked_executions_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.solid_queue_blocked_executions
    ADD CONSTRAINT solid_queue_blocked_executions_pkey PRIMARY KEY (id);


--
-- Name: solid_queue_claimed_executions solid_queue_claimed_executions_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.solid_queue_claimed_executions
    ADD CONSTRAINT solid_queue_claimed_executions_pkey PRIMARY KEY (id);


--
-- Name: solid_queue_failed_executions solid_queue_failed_executions_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.solid_queue_failed_executions
    ADD CONSTRAINT solid_queue_failed_executions_pkey PRIMARY KEY (id);


--
-- Name: solid_queue_jobs solid_queue_jobs_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.solid_queue_jobs
    ADD CONSTRAINT solid_queue_jobs_pkey PRIMARY KEY (id);


--
-- Name: solid_queue_pauses solid_queue_pauses_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.solid_queue_pauses
    ADD CONSTRAINT solid_queue_pauses_pkey PRIMARY KEY (id);


--
-- Name: solid_queue_processes solid_queue_processes_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.solid_queue_processes
    ADD CONSTRAINT solid_queue_processes_pkey PRIMARY KEY (id);


--
-- Name: solid_queue_ready_executions solid_queue_ready_executions_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.solid_queue_ready_executions
    ADD CONSTRAINT solid_queue_ready_executions_pkey PRIMARY KEY (id);


--
-- Name: solid_queue_recurring_executions solid_queue_recurring_executions_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.solid_queue_recurring_executions
    ADD CONSTRAINT solid_queue_recurring_executions_pkey PRIMARY KEY (id);


--
-- Name: solid_queue_recurring_tasks solid_queue_recurring_tasks_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.solid_queue_recurring_tasks
    ADD CONSTRAINT solid_queue_recurring_tasks_pkey PRIMARY KEY (id);


--
-- Name: solid_queue_scheduled_executions solid_queue_scheduled_executions_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.solid_queue_scheduled_executions
    ADD CONSTRAINT solid_queue_scheduled_executions_pkey PRIMARY KEY (id);


--
-- Name: solid_queue_semaphores solid_queue_semaphores_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.solid_queue_semaphores
    ADD CONSTRAINT solid_queue_semaphores_pkey PRIMARY KEY (id);


--
-- Name: statement_imports statement_imports_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.statement_imports
    ADD CONSTRAINT statement_imports_pkey PRIMARY KEY (id);


--
-- Name: statement_lines statement_lines_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.statement_lines
    ADD CONSTRAINT statement_lines_pkey PRIMARY KEY (id);


--
-- Name: users users_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.users
    ADD CONSTRAINT users_pkey PRIMARY KEY (id);


--
-- Name: vendors vendors_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.vendors
    ADD CONSTRAINT vendors_pkey PRIMARY KEY (id);


--
-- Name: weddings weddings_pkey; Type: CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.weddings
    ADD CONSTRAINT weddings_pkey PRIMARY KEY (id);


--
-- Name: index_account_entries_on_account_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX index_account_entries_on_account_id ON public.account_entries USING btree (account_id);


--
-- Name: index_account_entries_on_account_id_and_occurred_on; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX index_account_entries_on_account_id_and_occurred_on ON public.account_entries USING btree (account_id, occurred_on);


--
-- Name: index_account_entries_on_wedding_id_and_id; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX index_account_entries_on_wedding_id_and_id ON public.account_entries USING btree (wedding_id, id);


--
-- Name: index_accounts_on_wedding_id_and_id; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX index_accounts_on_wedding_id_and_id ON public.accounts USING btree (wedding_id, id);


--
-- Name: index_attachments_on_contract_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX index_attachments_on_contract_id ON public.attachments USING btree (contract_id);


--
-- Name: index_attachments_on_payment_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX index_attachments_on_payment_id ON public.attachments USING btree (payment_id);


--
-- Name: index_attachments_on_storage_key; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX index_attachments_on_storage_key ON public.attachments USING btree (storage_key);


--
-- Name: index_attachments_on_uploaded_by_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX index_attachments_on_uploaded_by_id ON public.attachments USING btree (uploaded_by_id);


--
-- Name: index_attachments_on_wedding_id_and_id; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX index_attachments_on_wedding_id_and_id ON public.attachments USING btree (wedding_id, id);


--
-- Name: index_audit_events_on_auditable_type_and_auditable_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX index_audit_events_on_auditable_type_and_auditable_id ON public.audit_events USING btree (auditable_type, auditable_id);


--
-- Name: index_audit_events_on_user_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX index_audit_events_on_user_id ON public.audit_events USING btree (user_id);


--
-- Name: index_audit_events_on_wedding_id_and_created_at; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX index_audit_events_on_wedding_id_and_created_at ON public.audit_events USING btree (wedding_id, created_at);


--
-- Name: index_audit_events_on_wedding_id_and_id; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX index_audit_events_on_wedding_id_and_id ON public.audit_events USING btree (wedding_id, id);


--
-- Name: index_balance_snapshots_on_account_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX index_balance_snapshots_on_account_id ON public.balance_snapshots USING btree (account_id);


--
-- Name: index_balance_snapshots_on_account_id_and_observed_on; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX index_balance_snapshots_on_account_id_and_observed_on ON public.balance_snapshots USING btree (account_id, observed_on);


--
-- Name: index_balance_snapshots_on_wedding_id_and_id; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX index_balance_snapshots_on_wedding_id_and_id ON public.balance_snapshots USING btree (wedding_id, id);


--
-- Name: index_bill_occurrences_on_bill_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX index_bill_occurrences_on_bill_id ON public.bill_occurrences USING btree (bill_id);


--
-- Name: index_bill_occurrences_on_bill_id_and_month; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX index_bill_occurrences_on_bill_id_and_month ON public.bill_occurrences USING btree (bill_id, month);


--
-- Name: index_bill_occurrences_on_wedding_id_and_id; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX index_bill_occurrences_on_wedding_id_and_id ON public.bill_occurrences USING btree (wedding_id, id);


--
-- Name: index_bill_occurrences_on_wedding_id_and_month; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX index_bill_occurrences_on_wedding_id_and_month ON public.bill_occurrences USING btree (wedding_id, month);


--
-- Name: index_bill_occurrences_one_per_account_entry; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX index_bill_occurrences_one_per_account_entry ON public.bill_occurrences USING btree (account_entry_id) WHERE (account_entry_id IS NOT NULL);


--
-- Name: index_bills_on_wedding_id_and_id; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX index_bills_on_wedding_id_and_id ON public.bills USING btree (wedding_id, id);


--
-- Name: index_budget_lines_on_category_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX index_budget_lines_on_category_id ON public.budget_lines USING btree (category_id);


--
-- Name: index_budget_lines_on_wedding_id_and_id; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX index_budget_lines_on_wedding_id_and_id ON public.budget_lines USING btree (wedding_id, id);


--
-- Name: index_categories_on_wedding_and_name; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX index_categories_on_wedding_and_name ON public.categories USING btree (wedding_id, lower(name));


--
-- Name: index_categories_on_wedding_id_and_id; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX index_categories_on_wedding_id_and_id ON public.categories USING btree (wedding_id, id);


--
-- Name: index_cdi_rates_on_date; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX index_cdi_rates_on_date ON public.cdi_rates USING btree (date);


--
-- Name: index_contracts_on_category_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX index_contracts_on_category_id ON public.contracts USING btree (category_id);


--
-- Name: index_contracts_on_vendor_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX index_contracts_on_vendor_id ON public.contracts USING btree (vendor_id);


--
-- Name: index_contracts_on_wedding_id_and_id; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX index_contracts_on_wedding_id_and_id ON public.contracts USING btree (wedding_id, id);


--
-- Name: index_due_digests_on_wedding_id_and_id; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX index_due_digests_on_wedding_id_and_id ON public.due_digests USING btree (wedding_id, id);


--
-- Name: index_due_digests_on_wedding_id_and_sent_on; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX index_due_digests_on_wedding_id_and_sent_on ON public.due_digests USING btree (wedding_id, sent_on);


--
-- Name: index_guests_on_wedding_id_and_id; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX index_guests_on_wedding_id_and_id ON public.guests USING btree (wedding_id, id);


--
-- Name: index_guests_on_wedding_id_and_invite_code; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX index_guests_on_wedding_id_and_invite_code ON public.guests USING btree (wedding_id, invite_code);


--
-- Name: index_installments_on_contract_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX index_installments_on_contract_id ON public.installments USING btree (contract_id);


--
-- Name: index_installments_on_contract_id_and_number; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX index_installments_on_contract_id_and_number ON public.installments USING btree (contract_id, number);


--
-- Name: index_installments_on_wedding_id_and_due_on; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX index_installments_on_wedding_id_and_due_on ON public.installments USING btree (wedding_id, due_on);


--
-- Name: index_installments_on_wedding_id_and_id; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX index_installments_on_wedding_id_and_id ON public.installments USING btree (wedding_id, id);


--
-- Name: index_investment_entries_on_investment_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX index_investment_entries_on_investment_id ON public.investment_entries USING btree (investment_id);


--
-- Name: index_investment_entries_on_investment_id_and_occurred_on; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX index_investment_entries_on_investment_id_and_occurred_on ON public.investment_entries USING btree (investment_id, occurred_on);


--
-- Name: index_investment_entries_on_wedding_id_and_id; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX index_investment_entries_on_wedding_id_and_id ON public.investment_entries USING btree (wedding_id, id);


--
-- Name: index_investment_entries_one_per_account_entry; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX index_investment_entries_one_per_account_entry ON public.investment_entries USING btree (account_entry_id) WHERE (account_entry_id IS NOT NULL);


--
-- Name: index_investments_on_account_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX index_investments_on_account_id ON public.investments USING btree (account_id);


--
-- Name: index_investments_on_wedding_id_and_id; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX index_investments_on_wedding_id_and_id ON public.investments USING btree (wedding_id, id);


--
-- Name: index_invitations_on_invited_by_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX index_invitations_on_invited_by_id ON public.invitations USING btree (invited_by_id);


--
-- Name: index_invitations_on_token_digest; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX index_invitations_on_token_digest ON public.invitations USING btree (token_digest);


--
-- Name: index_invitations_on_wedding_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX index_invitations_on_wedding_id ON public.invitations USING btree (wedding_id);


--
-- Name: index_invitations_pending_per_email; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX index_invitations_pending_per_email ON public.invitations USING btree (wedding_id, email) WHERE (accepted_at IS NULL);


--
-- Name: index_memberships_on_user_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX index_memberships_on_user_id ON public.memberships USING btree (user_id);


--
-- Name: index_memberships_on_user_id_and_wedding_id; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX index_memberships_on_user_id_and_wedding_id ON public.memberships USING btree (user_id, wedding_id);


--
-- Name: index_memberships_on_wedding_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX index_memberships_on_wedding_id ON public.memberships USING btree (wedding_id);


--
-- Name: index_payment_allocations_on_installment_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX index_payment_allocations_on_installment_id ON public.payment_allocations USING btree (installment_id);


--
-- Name: index_payment_allocations_on_payment_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX index_payment_allocations_on_payment_id ON public.payment_allocations USING btree (payment_id);


--
-- Name: index_payment_allocations_on_payment_id_and_installment_id; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX index_payment_allocations_on_payment_id_and_installment_id ON public.payment_allocations USING btree (payment_id, installment_id);


--
-- Name: index_payment_allocations_on_wedding_id_and_id; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX index_payment_allocations_on_wedding_id_and_id ON public.payment_allocations USING btree (wedding_id, id);


--
-- Name: index_payments_on_account_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX index_payments_on_account_id ON public.payments USING btree (account_id);


--
-- Name: index_payments_on_category_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX index_payments_on_category_id ON public.payments USING btree (category_id);


--
-- Name: index_payments_on_vendor_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX index_payments_on_vendor_id ON public.payments USING btree (vendor_id);


--
-- Name: index_payments_on_wedding_id_and_id; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX index_payments_on_wedding_id_and_id ON public.payments USING btree (wedding_id, id);


--
-- Name: index_payments_on_wedding_id_and_paid_on; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX index_payments_on_wedding_id_and_paid_on ON public.payments USING btree (wedding_id, paid_on);


--
-- Name: index_sessions_on_expires_at; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX index_sessions_on_expires_at ON public.sessions USING btree (expires_at);


--
-- Name: index_sessions_on_token_digest; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX index_sessions_on_token_digest ON public.sessions USING btree (token_digest);


--
-- Name: index_sessions_on_user_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX index_sessions_on_user_id ON public.sessions USING btree (user_id);


--
-- Name: index_sessions_on_wedding_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX index_sessions_on_wedding_id ON public.sessions USING btree (wedding_id);


--
-- Name: index_solid_queue_batch_executions_on_batch_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX index_solid_queue_batch_executions_on_batch_id ON public.solid_queue_batch_executions USING btree (batch_id);


--
-- Name: index_solid_queue_batch_executions_on_job_id; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX index_solid_queue_batch_executions_on_job_id ON public.solid_queue_batch_executions USING btree (job_id);


--
-- Name: index_solid_queue_batches_on_active_job_batch_id; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX index_solid_queue_batches_on_active_job_batch_id ON public.solid_queue_batches USING btree (active_job_batch_id);


--
-- Name: index_solid_queue_batches_on_finished_at; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX index_solid_queue_batches_on_finished_at ON public.solid_queue_batches USING btree (finished_at);


--
-- Name: index_solid_queue_blocked_executions_for_maintenance; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX index_solid_queue_blocked_executions_for_maintenance ON public.solid_queue_blocked_executions USING btree (expires_at, concurrency_key);


--
-- Name: index_solid_queue_blocked_executions_for_release; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX index_solid_queue_blocked_executions_for_release ON public.solid_queue_blocked_executions USING btree (concurrency_key, priority, job_id);


--
-- Name: index_solid_queue_blocked_executions_on_job_id; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX index_solid_queue_blocked_executions_on_job_id ON public.solid_queue_blocked_executions USING btree (job_id);


--
-- Name: index_solid_queue_claimed_executions_on_job_id; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX index_solid_queue_claimed_executions_on_job_id ON public.solid_queue_claimed_executions USING btree (job_id);


--
-- Name: index_solid_queue_claimed_executions_on_process_id_and_job_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX index_solid_queue_claimed_executions_on_process_id_and_job_id ON public.solid_queue_claimed_executions USING btree (process_id, job_id);


--
-- Name: index_solid_queue_dispatch_all; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX index_solid_queue_dispatch_all ON public.solid_queue_scheduled_executions USING btree (scheduled_at, priority, job_id);


--
-- Name: index_solid_queue_failed_executions_on_job_id; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX index_solid_queue_failed_executions_on_job_id ON public.solid_queue_failed_executions USING btree (job_id);


--
-- Name: index_solid_queue_jobs_for_alerting; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX index_solid_queue_jobs_for_alerting ON public.solid_queue_jobs USING btree (scheduled_at, finished_at);


--
-- Name: index_solid_queue_jobs_for_filtering; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX index_solid_queue_jobs_for_filtering ON public.solid_queue_jobs USING btree (queue_name, finished_at);


--
-- Name: index_solid_queue_jobs_on_active_job_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX index_solid_queue_jobs_on_active_job_id ON public.solid_queue_jobs USING btree (active_job_id);


--
-- Name: index_solid_queue_jobs_on_batch_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX index_solid_queue_jobs_on_batch_id ON public.solid_queue_jobs USING btree (batch_id);


--
-- Name: index_solid_queue_jobs_on_class_name; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX index_solid_queue_jobs_on_class_name ON public.solid_queue_jobs USING btree (class_name);


--
-- Name: index_solid_queue_jobs_on_finished_at; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX index_solid_queue_jobs_on_finished_at ON public.solid_queue_jobs USING btree (finished_at);


--
-- Name: index_solid_queue_pauses_on_queue_name; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX index_solid_queue_pauses_on_queue_name ON public.solid_queue_pauses USING btree (queue_name);


--
-- Name: index_solid_queue_poll_all; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX index_solid_queue_poll_all ON public.solid_queue_ready_executions USING btree (priority, job_id);


--
-- Name: index_solid_queue_poll_by_queue; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX index_solid_queue_poll_by_queue ON public.solid_queue_ready_executions USING btree (queue_name, priority, job_id);


--
-- Name: index_solid_queue_processes_on_last_heartbeat_at; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX index_solid_queue_processes_on_last_heartbeat_at ON public.solid_queue_processes USING btree (last_heartbeat_at);


--
-- Name: index_solid_queue_processes_on_name_and_supervisor_id; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX index_solid_queue_processes_on_name_and_supervisor_id ON public.solid_queue_processes USING btree (name, supervisor_id);


--
-- Name: index_solid_queue_processes_on_supervisor_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX index_solid_queue_processes_on_supervisor_id ON public.solid_queue_processes USING btree (supervisor_id);


--
-- Name: index_solid_queue_ready_executions_on_job_id; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX index_solid_queue_ready_executions_on_job_id ON public.solid_queue_ready_executions USING btree (job_id);


--
-- Name: index_solid_queue_recurring_executions_on_job_id; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX index_solid_queue_recurring_executions_on_job_id ON public.solid_queue_recurring_executions USING btree (job_id);


--
-- Name: index_solid_queue_recurring_executions_on_task_key_and_run_at; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX index_solid_queue_recurring_executions_on_task_key_and_run_at ON public.solid_queue_recurring_executions USING btree (task_key, run_at);


--
-- Name: index_solid_queue_recurring_tasks_on_key; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX index_solid_queue_recurring_tasks_on_key ON public.solid_queue_recurring_tasks USING btree (key);


--
-- Name: index_solid_queue_recurring_tasks_on_static; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX index_solid_queue_recurring_tasks_on_static ON public.solid_queue_recurring_tasks USING btree (static);


--
-- Name: index_solid_queue_scheduled_executions_on_job_id; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX index_solid_queue_scheduled_executions_on_job_id ON public.solid_queue_scheduled_executions USING btree (job_id);


--
-- Name: index_solid_queue_semaphores_on_expires_at; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX index_solid_queue_semaphores_on_expires_at ON public.solid_queue_semaphores USING btree (expires_at);


--
-- Name: index_solid_queue_semaphores_on_key; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX index_solid_queue_semaphores_on_key ON public.solid_queue_semaphores USING btree (key);


--
-- Name: index_solid_queue_semaphores_on_key_and_value; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX index_solid_queue_semaphores_on_key_and_value ON public.solid_queue_semaphores USING btree (key, value);


--
-- Name: index_statement_imports_on_account_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX index_statement_imports_on_account_id ON public.statement_imports USING btree (account_id);


--
-- Name: index_statement_imports_on_imported_by_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX index_statement_imports_on_imported_by_id ON public.statement_imports USING btree (imported_by_id);


--
-- Name: index_statement_imports_on_wedding_id_and_id; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX index_statement_imports_on_wedding_id_and_id ON public.statement_imports USING btree (wedding_id, id);


--
-- Name: index_statement_lines_on_account_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX index_statement_lines_on_account_id ON public.statement_lines USING btree (account_id);


--
-- Name: index_statement_lines_on_account_id_and_fingerprint; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX index_statement_lines_on_account_id_and_fingerprint ON public.statement_lines USING btree (account_id, fingerprint);


--
-- Name: index_statement_lines_on_statement_import_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX index_statement_lines_on_statement_import_id ON public.statement_lines USING btree (statement_import_id);


--
-- Name: index_statement_lines_on_wedding_id_and_id; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX index_statement_lines_on_wedding_id_and_id ON public.statement_lines USING btree (wedding_id, id);


--
-- Name: index_statement_lines_on_wedding_id_and_posted_on; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX index_statement_lines_on_wedding_id_and_posted_on ON public.statement_lines USING btree (wedding_id, posted_on);


--
-- Name: index_statement_lines_one_per_entry; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX index_statement_lines_one_per_entry ON public.statement_lines USING btree (account_entry_id) WHERE (account_entry_id IS NOT NULL);


--
-- Name: index_statement_lines_one_per_payment; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX index_statement_lines_one_per_payment ON public.statement_lines USING btree (payment_id) WHERE (payment_id IS NOT NULL);


--
-- Name: index_users_on_email; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX index_users_on_email ON public.users USING btree (email);


--
-- Name: index_vendors_on_category_id; Type: INDEX; Schema: public; Owner: -
--

CREATE INDEX index_vendors_on_category_id ON public.vendors USING btree (category_id);


--
-- Name: index_vendors_on_wedding_id_and_id; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX index_vendors_on_wedding_id_and_id ON public.vendors USING btree (wedding_id, id);


--
-- Name: index_weddings_on_slug; Type: INDEX; Schema: public; Owner: -
--

CREATE UNIQUE INDEX index_weddings_on_slug ON public.weddings USING btree (slug);


--
-- Name: audit_events audit_events_append_only; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER audit_events_append_only BEFORE DELETE OR UPDATE ON public.audit_events FOR EACH ROW EXECUTE FUNCTION public.forbid_audit_event_changes();


--
-- Name: installments installments_cover_allocations; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER installments_cover_allocations AFTER UPDATE OF amount_cents ON public.installments FOR EACH ROW EXECUTE FUNCTION public.enforce_allocation_limits();


--
-- Name: payment_allocations payment_allocations_within_limits; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER payment_allocations_within_limits AFTER INSERT OR UPDATE ON public.payment_allocations FOR EACH ROW EXECUTE FUNCTION public.enforce_allocation_limits();


--
-- Name: payments payments_cover_allocations; Type: TRIGGER; Schema: public; Owner: -
--

CREATE TRIGGER payments_cover_allocations AFTER UPDATE OF amount_cents ON public.payments FOR EACH ROW EXECUTE FUNCTION public.enforce_allocation_limits();


--
-- Name: account_entries fk_account_entries_account_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.account_entries
    ADD CONSTRAINT fk_account_entries_account_id FOREIGN KEY (wedding_id, account_id) REFERENCES public.accounts(wedding_id, id);


--
-- Name: attachments fk_attachments_contract_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.attachments
    ADD CONSTRAINT fk_attachments_contract_id FOREIGN KEY (wedding_id, contract_id) REFERENCES public.contracts(wedding_id, id);


--
-- Name: attachments fk_attachments_payment_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.attachments
    ADD CONSTRAINT fk_attachments_payment_id FOREIGN KEY (wedding_id, payment_id) REFERENCES public.payments(wedding_id, id);


--
-- Name: balance_snapshots fk_balance_snapshots_account_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.balance_snapshots
    ADD CONSTRAINT fk_balance_snapshots_account_id FOREIGN KEY (wedding_id, account_id) REFERENCES public.accounts(wedding_id, id);


--
-- Name: bill_occurrences fk_bill_occurrences_account_entry_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.bill_occurrences
    ADD CONSTRAINT fk_bill_occurrences_account_entry_id FOREIGN KEY (wedding_id, account_entry_id) REFERENCES public.account_entries(wedding_id, id);


--
-- Name: bill_occurrences fk_bill_occurrences_bill_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.bill_occurrences
    ADD CONSTRAINT fk_bill_occurrences_bill_id FOREIGN KEY (wedding_id, bill_id) REFERENCES public.bills(wedding_id, id) ON DELETE CASCADE;


--
-- Name: budget_lines fk_budget_lines_category_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.budget_lines
    ADD CONSTRAINT fk_budget_lines_category_id FOREIGN KEY (wedding_id, category_id) REFERENCES public.categories(wedding_id, id) ON DELETE CASCADE;


--
-- Name: contracts fk_contracts_category_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.contracts
    ADD CONSTRAINT fk_contracts_category_id FOREIGN KEY (wedding_id, category_id) REFERENCES public.categories(wedding_id, id);


--
-- Name: contracts fk_contracts_vendor_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.contracts
    ADD CONSTRAINT fk_contracts_vendor_id FOREIGN KEY (wedding_id, vendor_id) REFERENCES public.vendors(wedding_id, id);


--
-- Name: installments fk_installments_contract_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.installments
    ADD CONSTRAINT fk_installments_contract_id FOREIGN KEY (wedding_id, contract_id) REFERENCES public.contracts(wedding_id, id) ON DELETE CASCADE;


--
-- Name: investment_entries fk_investment_entries_account_entry_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.investment_entries
    ADD CONSTRAINT fk_investment_entries_account_entry_id FOREIGN KEY (wedding_id, account_entry_id) REFERENCES public.account_entries(wedding_id, id);


--
-- Name: investment_entries fk_investment_entries_investment_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.investment_entries
    ADD CONSTRAINT fk_investment_entries_investment_id FOREIGN KEY (wedding_id, investment_id) REFERENCES public.investments(wedding_id, id) ON DELETE CASCADE;


--
-- Name: investments fk_investments_account_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.investments
    ADD CONSTRAINT fk_investments_account_id FOREIGN KEY (wedding_id, account_id) REFERENCES public.accounts(wedding_id, id);


--
-- Name: payment_allocations fk_payment_allocations_installment_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.payment_allocations
    ADD CONSTRAINT fk_payment_allocations_installment_id FOREIGN KEY (wedding_id, installment_id) REFERENCES public.installments(wedding_id, id);


--
-- Name: payment_allocations fk_payment_allocations_payment_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.payment_allocations
    ADD CONSTRAINT fk_payment_allocations_payment_id FOREIGN KEY (wedding_id, payment_id) REFERENCES public.payments(wedding_id, id) ON DELETE CASCADE;


--
-- Name: payments fk_payments_account_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.payments
    ADD CONSTRAINT fk_payments_account_id FOREIGN KEY (wedding_id, account_id) REFERENCES public.accounts(wedding_id, id);


--
-- Name: payments fk_payments_category_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.payments
    ADD CONSTRAINT fk_payments_category_id FOREIGN KEY (wedding_id, category_id) REFERENCES public.categories(wedding_id, id);


--
-- Name: payments fk_payments_vendor_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.payments
    ADD CONSTRAINT fk_payments_vendor_id FOREIGN KEY (wedding_id, vendor_id) REFERENCES public.vendors(wedding_id, id);


--
-- Name: statement_imports fk_rails_06aa65c791; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.statement_imports
    ADD CONSTRAINT fk_rails_06aa65c791 FOREIGN KEY (wedding_id) REFERENCES public.weddings(id);


--
-- Name: contracts fk_rails_094d980c05; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.contracts
    ADD CONSTRAINT fk_rails_094d980c05 FOREIGN KEY (wedding_id) REFERENCES public.weddings(id);


--
-- Name: attachments fk_rails_1dff75ab02; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.attachments
    ADD CONSTRAINT fk_rails_1dff75ab02 FOREIGN KEY (wedding_id) REFERENCES public.weddings(id);


--
-- Name: sessions fk_rails_20ef0ac69f; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.sessions
    ADD CONSTRAINT fk_rails_20ef0ac69f FOREIGN KEY (wedding_id) REFERENCES public.weddings(id) ON DELETE SET NULL;


--
-- Name: solid_queue_recurring_executions fk_rails_318a5533ed; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.solid_queue_recurring_executions
    ADD CONSTRAINT fk_rails_318a5533ed FOREIGN KEY (job_id) REFERENCES public.solid_queue_jobs(id) ON DELETE CASCADE;


--
-- Name: solid_queue_failed_executions fk_rails_39bbc7a631; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.solid_queue_failed_executions
    ADD CONSTRAINT fk_rails_39bbc7a631 FOREIGN KEY (job_id) REFERENCES public.solid_queue_jobs(id) ON DELETE CASCADE;


--
-- Name: invitations fk_rails_3f527f5adc; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.invitations
    ADD CONSTRAINT fk_rails_3f527f5adc FOREIGN KEY (wedding_id) REFERENCES public.weddings(id) ON DELETE CASCADE;


--
-- Name: memberships fk_rails_49c43fb42e; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.memberships
    ADD CONSTRAINT fk_rails_49c43fb42e FOREIGN KEY (wedding_id) REFERENCES public.weddings(id) ON DELETE CASCADE;


--
-- Name: solid_queue_blocked_executions fk_rails_4cd34e2228; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.solid_queue_blocked_executions
    ADD CONSTRAINT fk_rails_4cd34e2228 FOREIGN KEY (job_id) REFERENCES public.solid_queue_jobs(id) ON DELETE CASCADE;


--
-- Name: bills fk_rails_5fbdd0871c; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.bills
    ADD CONSTRAINT fk_rails_5fbdd0871c FOREIGN KEY (wedding_id) REFERENCES public.weddings(id);


--
-- Name: account_entries fk_rails_6164f74086; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.account_entries
    ADD CONSTRAINT fk_rails_6164f74086 FOREIGN KEY (wedding_id) REFERENCES public.weddings(id);


--
-- Name: due_digests fk_rails_68187b28f5; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.due_digests
    ADD CONSTRAINT fk_rails_68187b28f5 FOREIGN KEY (wedding_id) REFERENCES public.weddings(id);


--
-- Name: balance_snapshots fk_rails_6cf74df8cc; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.balance_snapshots
    ADD CONSTRAINT fk_rails_6cf74df8cc FOREIGN KEY (wedding_id) REFERENCES public.weddings(id);


--
-- Name: sessions fk_rails_758836b4f0; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.sessions
    ADD CONSTRAINT fk_rails_758836b4f0 FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE CASCADE;


--
-- Name: solid_queue_batch_executions fk_rails_7c5e073422; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.solid_queue_batch_executions
    ADD CONSTRAINT fk_rails_7c5e073422 FOREIGN KEY (batch_id) REFERENCES public.solid_queue_batches(id) ON DELETE CASCADE;


--
-- Name: solid_queue_ready_executions fk_rails_81fcbd66af; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.solid_queue_ready_executions
    ADD CONSTRAINT fk_rails_81fcbd66af FOREIGN KEY (job_id) REFERENCES public.solid_queue_jobs(id) ON DELETE CASCADE;


--
-- Name: memberships fk_rails_99326fb65d; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.memberships
    ADD CONSTRAINT fk_rails_99326fb65d FOREIGN KEY (user_id) REFERENCES public.users(id) ON DELETE CASCADE;


--
-- Name: solid_queue_claimed_executions fk_rails_9cfe4d4944; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.solid_queue_claimed_executions
    ADD CONSTRAINT fk_rails_9cfe4d4944 FOREIGN KEY (job_id) REFERENCES public.solid_queue_jobs(id) ON DELETE CASCADE;


--
-- Name: investment_entries fk_rails_a324776585; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.investment_entries
    ADD CONSTRAINT fk_rails_a324776585 FOREIGN KEY (wedding_id) REFERENCES public.weddings(id);


--
-- Name: categories fk_rails_a428d16805; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.categories
    ADD CONSTRAINT fk_rails_a428d16805 FOREIGN KEY (wedding_id) REFERENCES public.weddings(id);


--
-- Name: budget_lines fk_rails_a82fb0c653; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.budget_lines
    ADD CONSTRAINT fk_rails_a82fb0c653 FOREIGN KEY (wedding_id) REFERENCES public.weddings(id);


--
-- Name: installments fk_rails_b6b44712ef; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.installments
    ADD CONSTRAINT fk_rails_b6b44712ef FOREIGN KEY (wedding_id) REFERENCES public.weddings(id);


--
-- Name: attachments fk_rails_b8dde915ef; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.attachments
    ADD CONSTRAINT fk_rails_b8dde915ef FOREIGN KEY (uploaded_by_id) REFERENCES public.users(id);


--
-- Name: accounts fk_rails_bad31857c9; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.accounts
    ADD CONSTRAINT fk_rails_bad31857c9 FOREIGN KEY (wedding_id) REFERENCES public.weddings(id);


--
-- Name: solid_queue_batch_executions fk_rails_bc9f981155; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.solid_queue_batch_executions
    ADD CONSTRAINT fk_rails_bc9f981155 FOREIGN KEY (job_id) REFERENCES public.solid_queue_jobs(id) ON DELETE CASCADE;


--
-- Name: solid_queue_scheduled_executions fk_rails_c4316f352d; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.solid_queue_scheduled_executions
    ADD CONSTRAINT fk_rails_c4316f352d FOREIGN KEY (job_id) REFERENCES public.solid_queue_jobs(id) ON DELETE CASCADE;


--
-- Name: payment_allocations fk_rails_c917989443; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.payment_allocations
    ADD CONSTRAINT fk_rails_c917989443 FOREIGN KEY (wedding_id) REFERENCES public.weddings(id);


--
-- Name: audit_events fk_rails_d27dff91d1; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.audit_events
    ADD CONSTRAINT fk_rails_d27dff91d1 FOREIGN KEY (user_id) REFERENCES public.users(id);


--
-- Name: bill_occurrences fk_rails_d46ada1d25; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.bill_occurrences
    ADD CONSTRAINT fk_rails_d46ada1d25 FOREIGN KEY (wedding_id) REFERENCES public.weddings(id);


--
-- Name: statement_imports fk_rails_d506f73121; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.statement_imports
    ADD CONSTRAINT fk_rails_d506f73121 FOREIGN KEY (imported_by_id) REFERENCES public.users(id);


--
-- Name: statement_lines fk_rails_d6b88d5b92; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.statement_lines
    ADD CONSTRAINT fk_rails_d6b88d5b92 FOREIGN KEY (wedding_id) REFERENCES public.weddings(id);


--
-- Name: audit_events fk_rails_d6bdd62e12; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.audit_events
    ADD CONSTRAINT fk_rails_d6bdd62e12 FOREIGN KEY (wedding_id) REFERENCES public.weddings(id);


--
-- Name: invitations fk_rails_d799c974a1; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.invitations
    ADD CONSTRAINT fk_rails_d799c974a1 FOREIGN KEY (invited_by_id) REFERENCES public.users(id);


--
-- Name: guests fk_rails_d99b478b5f; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.guests
    ADD CONSTRAINT fk_rails_d99b478b5f FOREIGN KEY (wedding_id) REFERENCES public.weddings(id);


--
-- Name: payments fk_rails_dfb313a283; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.payments
    ADD CONSTRAINT fk_rails_dfb313a283 FOREIGN KEY (wedding_id) REFERENCES public.weddings(id);


--
-- Name: vendors fk_rails_e831b58e25; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.vendors
    ADD CONSTRAINT fk_rails_e831b58e25 FOREIGN KEY (wedding_id) REFERENCES public.weddings(id);


--
-- Name: investments fk_rails_ee9084d6a3; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.investments
    ADD CONSTRAINT fk_rails_ee9084d6a3 FOREIGN KEY (wedding_id) REFERENCES public.weddings(id);


--
-- Name: statement_imports fk_statement_imports_account_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.statement_imports
    ADD CONSTRAINT fk_statement_imports_account_id FOREIGN KEY (wedding_id, account_id) REFERENCES public.accounts(wedding_id, id);


--
-- Name: statement_lines fk_statement_lines_account_entry_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.statement_lines
    ADD CONSTRAINT fk_statement_lines_account_entry_id FOREIGN KEY (wedding_id, account_entry_id) REFERENCES public.account_entries(wedding_id, id);


--
-- Name: statement_lines fk_statement_lines_account_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.statement_lines
    ADD CONSTRAINT fk_statement_lines_account_id FOREIGN KEY (wedding_id, account_id) REFERENCES public.accounts(wedding_id, id);


--
-- Name: statement_lines fk_statement_lines_payment_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.statement_lines
    ADD CONSTRAINT fk_statement_lines_payment_id FOREIGN KEY (wedding_id, payment_id) REFERENCES public.payments(wedding_id, id);


--
-- Name: statement_lines fk_statement_lines_statement_import_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.statement_lines
    ADD CONSTRAINT fk_statement_lines_statement_import_id FOREIGN KEY (wedding_id, statement_import_id) REFERENCES public.statement_imports(wedding_id, id) ON DELETE CASCADE;


--
-- Name: vendors fk_vendors_category_id; Type: FK CONSTRAINT; Schema: public; Owner: -
--

ALTER TABLE ONLY public.vendors
    ADD CONSTRAINT fk_vendors_category_id FOREIGN KEY (wedding_id, category_id) REFERENCES public.categories(wedding_id, id);


--
-- Name: account_entries; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.account_entries ENABLE ROW LEVEL SECURITY;

--
-- Name: accounts; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.accounts ENABLE ROW LEVEL SECURITY;

--
-- Name: attachments; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.attachments ENABLE ROW LEVEL SECURITY;

--
-- Name: audit_events; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.audit_events ENABLE ROW LEVEL SECURITY;

--
-- Name: balance_snapshots; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.balance_snapshots ENABLE ROW LEVEL SECURITY;

--
-- Name: bill_occurrences; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.bill_occurrences ENABLE ROW LEVEL SECURITY;

--
-- Name: bills; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.bills ENABLE ROW LEVEL SECURITY;

--
-- Name: budget_lines; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.budget_lines ENABLE ROW LEVEL SECURITY;

--
-- Name: categories; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.categories ENABLE ROW LEVEL SECURITY;

--
-- Name: contracts; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.contracts ENABLE ROW LEVEL SECURITY;

--
-- Name: due_digests; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.due_digests ENABLE ROW LEVEL SECURITY;

--
-- Name: guests; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.guests ENABLE ROW LEVEL SECURITY;

--
-- Name: installments; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.installments ENABLE ROW LEVEL SECURITY;

--
-- Name: investment_entries; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.investment_entries ENABLE ROW LEVEL SECURITY;

--
-- Name: investments; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.investments ENABLE ROW LEVEL SECURITY;

--
-- Name: payment_allocations; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.payment_allocations ENABLE ROW LEVEL SECURITY;

--
-- Name: payments; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.payments ENABLE ROW LEVEL SECURITY;

--
-- Name: statement_imports; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.statement_imports ENABLE ROW LEVEL SECURITY;

--
-- Name: statement_lines; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.statement_lines ENABLE ROW LEVEL SECURITY;

--
-- Name: account_entries tenant_isolation; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY tenant_isolation ON public.account_entries USING ((wedding_id = public.current_wedding_id())) WITH CHECK ((wedding_id = public.current_wedding_id()));


--
-- Name: accounts tenant_isolation; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY tenant_isolation ON public.accounts USING ((wedding_id = public.current_wedding_id())) WITH CHECK ((wedding_id = public.current_wedding_id()));


--
-- Name: attachments tenant_isolation; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY tenant_isolation ON public.attachments USING ((wedding_id = public.current_wedding_id())) WITH CHECK ((wedding_id = public.current_wedding_id()));


--
-- Name: audit_events tenant_isolation; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY tenant_isolation ON public.audit_events USING ((wedding_id = public.current_wedding_id())) WITH CHECK ((wedding_id = public.current_wedding_id()));


--
-- Name: balance_snapshots tenant_isolation; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY tenant_isolation ON public.balance_snapshots USING ((wedding_id = public.current_wedding_id())) WITH CHECK ((wedding_id = public.current_wedding_id()));


--
-- Name: bill_occurrences tenant_isolation; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY tenant_isolation ON public.bill_occurrences USING ((wedding_id = public.current_wedding_id())) WITH CHECK ((wedding_id = public.current_wedding_id()));


--
-- Name: bills tenant_isolation; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY tenant_isolation ON public.bills USING ((wedding_id = public.current_wedding_id())) WITH CHECK ((wedding_id = public.current_wedding_id()));


--
-- Name: budget_lines tenant_isolation; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY tenant_isolation ON public.budget_lines USING ((wedding_id = public.current_wedding_id())) WITH CHECK ((wedding_id = public.current_wedding_id()));


--
-- Name: categories tenant_isolation; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY tenant_isolation ON public.categories USING ((wedding_id = public.current_wedding_id())) WITH CHECK ((wedding_id = public.current_wedding_id()));


--
-- Name: contracts tenant_isolation; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY tenant_isolation ON public.contracts USING ((wedding_id = public.current_wedding_id())) WITH CHECK ((wedding_id = public.current_wedding_id()));


--
-- Name: due_digests tenant_isolation; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY tenant_isolation ON public.due_digests USING ((wedding_id = public.current_wedding_id())) WITH CHECK ((wedding_id = public.current_wedding_id()));


--
-- Name: guests tenant_isolation; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY tenant_isolation ON public.guests USING ((wedding_id = public.current_wedding_id())) WITH CHECK ((wedding_id = public.current_wedding_id()));


--
-- Name: installments tenant_isolation; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY tenant_isolation ON public.installments USING ((wedding_id = public.current_wedding_id())) WITH CHECK ((wedding_id = public.current_wedding_id()));


--
-- Name: investment_entries tenant_isolation; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY tenant_isolation ON public.investment_entries USING ((wedding_id = public.current_wedding_id())) WITH CHECK ((wedding_id = public.current_wedding_id()));


--
-- Name: investments tenant_isolation; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY tenant_isolation ON public.investments USING ((wedding_id = public.current_wedding_id())) WITH CHECK ((wedding_id = public.current_wedding_id()));


--
-- Name: payment_allocations tenant_isolation; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY tenant_isolation ON public.payment_allocations USING ((wedding_id = public.current_wedding_id())) WITH CHECK ((wedding_id = public.current_wedding_id()));


--
-- Name: payments tenant_isolation; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY tenant_isolation ON public.payments USING ((wedding_id = public.current_wedding_id())) WITH CHECK ((wedding_id = public.current_wedding_id()));


--
-- Name: statement_imports tenant_isolation; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY tenant_isolation ON public.statement_imports USING ((wedding_id = public.current_wedding_id())) WITH CHECK ((wedding_id = public.current_wedding_id()));


--
-- Name: statement_lines tenant_isolation; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY tenant_isolation ON public.statement_lines USING ((wedding_id = public.current_wedding_id())) WITH CHECK ((wedding_id = public.current_wedding_id()));


--
-- Name: vendors tenant_isolation; Type: POLICY; Schema: public; Owner: -
--

CREATE POLICY tenant_isolation ON public.vendors USING ((wedding_id = public.current_wedding_id())) WITH CHECK ((wedding_id = public.current_wedding_id()));


--
-- Name: vendors; Type: ROW SECURITY; Schema: public; Owner: -
--

ALTER TABLE public.vendors ENABLE ROW LEVEL SECURITY;

--
-- PostgreSQL database dump complete
--

SET search_path TO "$user", public;

INSERT INTO "schema_migrations" (version) VALUES
('20261229100000'),
('20261218100000'),
('20261214101000'),
('20261214100000'),
('20261212107000'),
('20261212106000'),
('20261212105000'),
('20261212104000'),
('20261212103000'),
('20261212102000'),
('20261212101000'),
('20261212100000'),
('20261126234506');

