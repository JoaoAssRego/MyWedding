// Browser check of the critical flows, run inside the Compose network:
//
//   docker compose --profile e2e run --rm e2e
//
// Two passes. A brand-new couple signs up and goes from an empty wedding to a
// paid installment and an answered invitation, through the real interface.
// Then the seeded demo wedding (bin/rails db:seed) is opened on every screen,
// to catch a page that breaks with real data. Screenshots land in e2e/output.

import { mkdir } from "node:fs/promises";
import { chromium } from "playwright";

const BASE = process.env.E2E_BASE_URL ?? "http://web.test:5173";
const OUT = process.env.E2E_OUT ?? "e2e/output";
const DEMO = { email: process.env.E2E_DEMO_EMAIL, password: process.env.E2E_DEMO_PASSWORD };

const failures = [];
const note = (message) => console.log(`  ${message}`);

async function check(description, action) {
  try {
    await action();
    note(`ok    ${description}`);
  } catch (error) {
    failures.push(description);
    note(`FAIL  ${description}\n        ${String(error.message).split("\n")[0]}`);
  }
}

/** Calls the API from inside the page, so cookies and Origin are the browser's own. */
async function api(page, method, path, body) {
  return page.evaluate(
    async ([method, path, body]) => {
      const response = await fetch(`/api/v1${path}`, {
        method,
        headers: { Accept: "application/json", ...(body ? { "Content-Type": "application/json" } : {}) },
        body: body ? JSON.stringify(body) : undefined,
      });
      const payload = response.status === 204 ? null : await response.json();
      if (!response.ok) throw new Error(`${method} ${path} -> ${response.status} ${JSON.stringify(payload)}`);
      return payload?.data;
    },
    [method, path, body],
  );
}

/** Records what a page logs and which requests fail, to assert on afterwards. */
function watch(page) {
  const problems = [];
  page.on("pageerror", (error) => problems.push(`exception: ${error.message}`));
  page.on("console", (message) => {
    if (message.type() !== "error") return;
    // The app asks "who am I?" on every load; for a visitor the answer is 401,
    // and the browser logs every failed request by itself.
    if (message.text().includes("status of 401")) return;
    problems.push(`console: ${message.text()}`);
  });
  page.on("response", (response) => {
    if (response.status() >= 500) problems.push(`${response.status()} ${response.url()}`);
  });
  return problems;
}

/** Yesterday where the couple lives, as the API's YYYY-MM-DD. */
function yesterday() {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date(Date.now() - 86_400_000));
}

/** The chosen day, beside the calendar. */
function panel(page) {
  return page.getByRole("region", { name: "Dia selecionado" });
}

async function openStatements(page) {
  await page.getByRole("button", { name: "Adicionar" }).click();
  await page.getByRole("button", { name: /^Extratos do banco/ }).click();
  await page.getByRole("dialog").getByRole("heading", { name: "Extratos do banco" }).waitFor();
}

async function shot(page, name) {
  await page.screenshot({ path: `${OUT}/${name}.png`, fullPage: true });
}

async function newCouple(browser) {
  console.log("\nA new couple, from signup to a paid installment");
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 }, locale: "pt-BR", timezoneId: "America/Sao_Paulo" });
  const page = await context.newPage();
  const problems = watch(page);
  const stamp = Date.now();
  const slug = `e2e-${stamp}`;

  await check("signup creates the account and opens the dashboard", async () => {
    await page.goto(`${BASE}/criar-conta`);
    await page.getByLabel("Seu nome").fill("Teste de Navegador");
    await page.getByLabel("E-mail").fill(`e2e-${stamp}@example.com`);
    await page.getByLabel("Senha").fill(`browser-check-${stamp}`);
    await page.getByLabel(/Nome do casamento/).fill("Casamento de teste");
    await page.getByLabel(/^Data/).fill("2027-10-09");
    await page.getByRole("button", { name: "Criar conta" }).click();
    await page.getByRole("heading", { name: "Painel" }).waitFor();
    await page.getByText("Por onde começar").waitFor();
  });
  await shot(page, "01-empty-dashboard");

  // Supporting records go through the API; the flow under test is the contract and its payment.
  // The balance is read from the bank the day before: a checked balance already
  // includes what was paid on its own day, so one from today would not move.
  const account = await api(page, "POST", "/accounts", { name: "Conta do casamento", kind: "savings" });
  await api(page, "POST", "/balance_snapshots", { account_id: account.id, observed_on: yesterday(), balance_cents: 2000000 });
  const category = await api(page, "POST", "/categories", { name: "Buffet" });
  await api(page, "POST", "/budget_lines", { category_id: category.id, description: "Jantar", planned_cents: 1000000 });
  await api(page, "POST", "/vendors", { name: "Sabores da Serra", category_id: category.id });

  await check("a contract of R$ 9.000,00 in 3 installments is created through the form", async () => {
    await page.goto(`${BASE}/contratos`);
    await page.getByRole("button", { name: "Novo contrato" }).click();
    const dialog = page.getByRole("dialog");
    await dialog.getByLabel("O que foi contratado").fill("Jantar para 100 convidados");
    await dialog.getByLabel("Valor total").fill("9000");
    await dialog.getByLabel("Quantidade").fill("3");
    await dialog.getByText("3 parcelas de").waitFor();
    // The same three payments, described as a down payment plus two parts.
    await dialog.getByLabel("Quantidade").fill("2");
    await dialog.getByLabel("Valor da entrada").fill("3000");
    await dialog.getByText("Entrada de R$ 3.000,00").waitFor();
    await dialog.getByText("mais 2 parcelas de R$ 3.000,00").waitFor();
    await shot(page, "02a-contract-form-down-payment");
    await dialog.getByRole("button", { name: "Criar contrato" }).click();
    await page.getByRole("heading", { name: "Sabores da Serra" }).waitFor();
    const rows = page.locator("tbody tr");
    if ((await rows.count()) !== 3) throw new Error(`expected 3 installments, saw ${await rows.count()}`);
    await rows.first().getByText("R$ 3.000,00").first().waitFor();
  });
  await shot(page, "02-contract");
  const contractUrl = page.url();

  await check("a vendor registered with a quote opens the contract form already filled in", async () => {
    // The old address of the vendor list leads to the page that took it in.
    await page.goto(`${BASE}/fornecedores`);
    await page.getByRole("heading", { name: "Contratos", level: 1 }).waitFor();
    await page.getByRole("button", { name: "Fornecedor", exact: true }).click();
    let dialog = page.getByRole("dialog");
    await dialog.getByLabel("Nome").fill("Doces da Vila");
    await dialog.getByLabel("Categoria").selectOption({ label: "Buffet" });
    // R$ 10.000 planned, R$ 9.000 contracted: this quote is R$ 200 over what is left.
    await dialog.getByLabel(/Valor cotado/).fill("1200");
    await dialog.getByRole("button", { name: "Salvar" }).click();
    await page.getByText("Fornecedor cadastrado.").waitFor();
    await page.getByText(/R\$\s200,00 acima do que resta/).waitFor();
    // The contract signed above has its card, with the next installment and the way to pay it.
    const card = page.getByRole("article", { name: "Sabores da Serra: Jantar para 100 convidados" });
    await card.getByText("0 de 3 parcelas pagas").waitFor();
    await card.getByText(/R\$\s3\.000,00 da 1ª parcela/).waitFor();
    await card.getByRole("button", { name: "Pagar a 1ª parcela de Sabores da Serra" }).waitFor();
    await shot(page, "02b-contracts");
    await page.getByRole("button", { name: "Fechar contrato com Doces da Vila" }).click();
    dialog = page.getByRole("dialog");
    const total = await dialog.getByLabel("Valor total").inputValue();
    if (total !== "1.200,00") throw new Error(`expected the quote as the total, got "${total}"`);
    const vendor = await dialog.getByLabel("Fornecedor").locator("option:checked").textContent();
    if (vendor !== "Doces da Vila") throw new Error(`expected the vendor to be chosen, got "${vendor}"`);
    await dialog.getByRole("button", { name: "Cancelar" }).click();
    const report = await api(page, "GET", "/reports/budget");
    if (report.totals.committed_cents !== 900000) throw new Error(`a quote changed what is committed: ${report.totals.committed_cents}`);
    await page.goto(contractUrl);
  });

  await check("something budgeted without a contract is listed as such, and is edited on the budget page", async () => {
    await page.goto(`${BASE}/contratos`);
    await page.getByRole("link", { name: "Editar orçamento" }).click();
    await page.getByRole("heading", { name: "Orçamento", level: 1 }).waitFor();
    await page.getByRole("button", { name: "Categoria", exact: true }).click();
    await page.getByRole("dialog").getByLabel("Nome").fill("Trajes");
    await page.getByRole("dialog").getByRole("button", { name: "Salvar" }).click();
    await page.getByRole("heading", { name: "Trajes" }).waitFor();
    await page.getByRole("button", { name: "Linha do orçamento" }).click();
    const dialog = page.getByRole("dialog");
    await dialog.getByLabel("Categoria").selectOption({ label: "Trajes" });
    await dialog.getByLabel("Descrição").fill("Vestido e terno");
    await dialog.getByLabel("Quanto pretendem gastar").fill("7000");
    await dialog.getByRole("button", { name: "Salvar" }).click();
    await page.getByText("Linha adicionada.").waitFor();
    await page.getByRole("main").getByRole("link", { name: "Contratos" }).click();
    await page.getByRole("heading", { name: "Trajes" }).waitFor();
    await page.getByText("Vestido e terno").waitFor();
    await page.getByText(/^R\$\s7\.000,00 orçados$/).waitFor();
    await page.goto(contractUrl);
  });

  await check("paying the first installment from its row marks it as paid", async () => {
    await page.getByRole("button", { name: "Pagar" }).first().click();
    const dialog = page.getByRole("dialog");
    await dialog.getByText("R$ 3.000,00 em parcelas").waitFor();
    await shot(page, "03-payment-form");
    await dialog.getByRole("button", { name: "Registrar pagamento" }).click();
    await page.getByText(/^Pagamento registrado em/).waitFor();
    await dialog.waitFor({ state: "detached" });
    await page.locator("tbody tr").first().getByText("Paga", { exact: true }).waitFor();
    await page.getByText("R$ 6.000,00").first().waitFor();
  });

  await check("the account balance went down by the payment", async () => {
    const accounts = await api(page, "GET", "/accounts");
    const balance = accounts.find((item) => item.id === account.id).balance_cents;
    if (balance !== 1700000) throw new Error(`expected 1700000 cents, got ${balance}`);
  });

  await check("an investment is created inside the account and a deposit moves cash into it", async () => {
    await page.goto(`${BASE}/contas/${account.id}`);
    await page.getByRole("button", { name: "Cadastrar um investimento" }).click();
    let dialog = page.getByRole("dialog");
    await dialog.getByLabel("Nome").fill("Caixinha");
    await dialog.getByLabel("Percentual do CDI").fill("100");
    await dialog.getByLabel(/Quanto vocês aportam por mês/).fill("500");
    await dialog.getByLabel(/Valor investido hoje/).fill("10000");
    await dialog.getByRole("button", { name: "Salvar" }).click();
    await page.getByText("Investimento criado.").waitFor();
    // What was already invested never was in the account's cash.
    await page.getByRole("button", { name: "Aportar" }).click();
    dialog = page.getByRole("dialog");
    await dialog.getByLabel("Valor").fill("2000");
    await dialog.getByRole("button", { name: "Aportar" }).click();
    await page.getByText("Aporte registrado.").waitFor();
    const fresh = await api(page, "GET", `/accounts/${account.id}`);
    if (fresh.balance_cents !== 1500000) throw new Error(`expected 1500000 cents in cash, got ${fresh.balance_cents}`);
    if (fresh.invested_cents !== 1200000) throw new Error(`expected 1200000 cents invested, got ${fresh.invested_cents}`);
  });
  await shot(page, "03a-account-with-investment");

  await check("the salary and the other income add up to the income of the month", async () => {
    await page.goto(`${BASE}/mensal`);
    await page.getByRole("heading", { name: "Controle mensal" }).waitFor();
    await page.getByRole("button", { name: "Informar a renda" }).click();
    const dialog = page.getByRole("dialog");
    await dialog.getByLabel(/Seu salário/).fill("7500");
    await dialog.getByLabel(/Outras rendas/).fill("500");
    await dialog.getByRole("button", { name: "Salvar" }).click();
    await page.getByText("Renda atualizada.").waitFor();
    await page.getByText(/outras R\$\s500,00/).waitFor();
    const report = await api(page, "GET", "/reports/monthly");
    if (report.income_cents !== 800000) throw new Error(`expected 800000 cents of income, got ${report.income_cents}`);
  });

  await check("a monthly bill is registered and paid from the account on the monthly page", async () => {
    await page.goto(`${BASE}/mensal`);
    await page.getByRole("heading", { name: "Controle mensal" }).waitFor();
    await page.getByRole("button", { name: "Cadastrar uma despesa" }).click();
    let dialog = page.getByRole("dialog");
    await dialog.getByLabel("Descrição").fill("Aluguel");
    await dialog.getByLabel("Valor esperado").fill("1800");
    await dialog.getByRole("button", { name: "Salvar" }).click();
    await page.getByText("Despesa cadastrada.").waitFor();
    // It lands on its day, which is the one chosen on the calendar.
    await page.getByRole("button", { name: /hoje: .*Aluguel, R\$\s1\.800,00, vence hoje/ }).waitFor();
    await panel(page).getByRole("button", { name: "Pagar Aluguel" }).click();
    dialog = page.getByRole("dialog");
    await dialog.getByLabel(/Saiu de qual conta/).selectOption({ label: "Conta do casamento" });
    await dialog.getByRole("button", { name: "Marcar como paga" }).click();
    await page.getByText(/^Aluguel: paga em/).waitFor();
    await page.locator(".recharts-surface").first().waitFor();
    const report = await api(page, "GET", "/reports/monthly");
    if (report.totals.bills_cents !== 180000) throw new Error(`expected 180000 cents of bills, got ${report.totals.bills_cents}`);
    if (report.bills[0].status !== "paid") throw new Error(`bill is ${report.bills[0].status}`);
    const fresh = await api(page, "GET", `/accounts/${account.id}`);
    if (fresh.balance_cents !== 1320000) throw new Error(`expected 1320000 cents in cash, got ${fresh.balance_cents}`);
  });
  await shot(page, "03c-monthly");

  await check("the calendar shows the contract's payment on the day it was made, and the filter hides the house", async () => {
    const day = page.getByRole("button", { name: /, hoje: / });
    await day.and(page.locator('[aria-label*="Sabores da Serra, R$"]')).waitFor();
    await page.getByRole("button", { name: "Casamento", exact: true }).click();
    await panel(page).getByText("Aluguel", { exact: true }).waitFor({ state: "detached" });
    await panel(page).getByText("Sabores da Serra", { exact: true }).waitFor();
    await page.getByRole("button", { name: "Tudo", exact: true }).click();
    await panel(page).getByText("Aluguel", { exact: true }).waitFor();
  });

  await check("a loose expense is recorded from the calendar, edited and deleted on its day", async () => {
    await page.getByRole("button", { name: "Adicionar" }).click();
    await page.getByRole("button", { name: /^Registrar pagamento/ }).click();
    let dialog = page.getByRole("dialog");
    await dialog.getByLabel("Valor", { exact: true }).fill("250");
    await dialog.getByLabel(/^Descrição/).fill("Convites");
    await dialog.getByRole("button", { name: "Registrar pagamento" }).click();
    await page.getByText(/^Pagamento registrado em/).waitFor();
    await panel(page).getByRole("button", { name: "Editar o pagamento de Convites" }).click();
    dialog = page.getByRole("dialog");
    await dialog.getByLabel("Valor", { exact: true }).fill("280");
    await dialog.getByRole("button", { name: "Salvar" }).click();
    await page.getByText("Pagamento atualizado.").waitFor();
    await panel(page).getByText("R$ 280,00").waitFor();
    await panel(page).getByRole("button", { name: "Excluir o pagamento de Convites" }).click();
    await page.getByRole("dialog").getByRole("button", { name: "Excluir" }).click();
    await page.getByText("Pagamento excluído.").waitFor();
    await panel(page).getByText("Convites", { exact: true }).waitFor({ state: "detached" });
  });

  await check("the month and the day live in the address: next month, a day, reload and Back", async () => {
    const title = page.getByRole("region", { name: "Calendário" }).getByRole("heading");
    const now = await title.textContent();
    await page.getByRole("button", { name: "Próximo mês" }).click();
    await page.waitForFunction((text) => document.querySelector('[aria-label="Calendário"] h2')?.textContent !== text, now);
    const next = await title.textContent();
    await page.getByRole("button", { name: /^\S+, 10 de / }).click();
    await panel(page).getByRole("heading", { name: /, 10 de / }).waitFor();
    await page.reload();
    await panel(page).getByRole("heading", { name: /, 10 de / }).waitFor();
    if ((await title.textContent()) !== next) throw new Error(`reload opened ${await title.textContent()}, not ${next}`);
    await page.goBack();
    await page.waitForFunction((text) => document.querySelector('[aria-label="Calendário"] h2')?.textContent === text, now);
  });

  await check("a bank statement is imported and reconciled on screen", async () => {
    const today = new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo" }).format(new Date());
    const csv = `Data;Descrição;Valor\n${today};PIX SABORES DA SERRA;-3000,00\n${today};TARIFA BANCARIA;-12,90\n`;
    await page.goto(`${BASE}/mensal`);
    await openStatements(page);
    await page.locator('input[type="file"]').setInputFiles({ name: "extrato.csv", mimeType: "text/csv", buffer: Buffer.from(csv) });
    await page.getByRole("button", { name: "Importar extrato" }).click();
    // The window closes on the day of the first line; both are pending there.
    await page.getByRole("dialog").waitFor({ state: "detached" });
    await panel(page).getByText("PIX SABORES DA SERRA").waitFor();
    await panel(page).getByRole("button", { name: "Conciliar", exact: true }).waitFor();
    await page.getByText("2 linhas do banco a conciliar").waitFor();
    await shot(page, "03b-statement");
    // The payment made above is found by amount and date; the bank fee has no pair.
    await openStatements(page);
    await page.getByRole("button", { name: "Conciliar automaticamente" }).click();
    await page.getByText("1 linha conciliada automaticamente.").waitFor();
    await shot(page, "03d-statements-window");
    await page.getByRole("button", { name: "Fechar", exact: true }).click();
    await panel(page).getByText("TARIFA BANCARIA").waitFor();
    await panel(page).getByRole("button", { name: "Ignorar" }).click();
    await page.getByText("Linha ignorada.").waitFor();
    await page.getByText(/do banco a conciliar/).waitFor({ state: "detached" });
    // What was decided can be undone from the same day.
    await panel(page).getByText("2 linhas já resolvidas").click();
    await panel(page).getByText("ligada a um pagamento").waitFor();
  });

  await check("the addresses of the old screens lead to the calendar", async () => {
    for (const path of ["/parcelas", "/pagamentos"]) {
      await page.goto(`${BASE}${path}`);
      await page.getByRole("heading", { name: "Controle mensal", level: 1 }).waitFor();
    }
    await page.goto(`${BASE}/extratos/1`);
    await page.getByRole("dialog").getByRole("heading", { name: "Extratos do banco" }).waitFor();
    const open = (await api(page, "GET", "/installments?status=open"))[0];
    await page.goto(`${BASE}/pagamentos?installment_id=${open.id}`);
    await page.getByRole("dialog").getByText("R$ 3.000,00 em parcelas").waitFor();
  });

  await check("a file is attached to the contract through a presigned upload", async () => {
    await page.goto(contractUrl);
    const pdf = Buffer.from("%PDF-1.4\n1 0 obj<</Type/Catalog>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF\n");
    await page.locator('input[type="file"]').setInputFiles({ name: "contrato-assinado.pdf", mimeType: "application/pdf", buffer: pdf });
    await page.getByText("Arquivo anexado.").waitFor();
    await page.getByText("contrato-assinado.pdf").waitFor();
  });

  await check("the dashboard answers that the money covers the installments", async () => {
    await page.goto(`${BASE}/`);
    await page.getByText("O dinheiro cobre todas as parcelas até o casamento").waitFor();
    await page.getByText("Projeção de caixa").waitFor();
    await page.locator(".recharts-surface").first().waitFor();
  });
  await shot(page, "04-dashboard");

  let code;
  await check("the public page is switched on and a guest is invited", async () => {
    await api(page, "PATCH", "/wedding", { public_enabled: true, slug, public_headline: "Vamos casar!", venue_name: "Casarão da Serra" });
    code = (await api(page, "POST", "/guests", { name: "Convidada de Teste", party_size: 2 })).invite_code;
    if (!code) throw new Error("no invite code");
  });

  await check("a guest, not logged in, confirms presence with the invite code", async () => {
    const guestContext = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: "pt-BR", timezoneId: "America/Sao_Paulo" });
    const guestPage = await guestContext.newPage();
    const guestProblems = watch(guestPage);
    await guestPage.goto(`${BASE}/w/${slug}`);
    await guestPage.getByText("Vamos casar!").waitFor();
    await guestPage.getByLabel("Código do convite").fill(code.toLowerCase());
    await guestPage.getByRole("button", { name: "Continuar" }).click();
    await guestPage.getByText("Vou", { exact: true }).click();
    await guestPage.getByLabel("Quantas pessoas vêm?").waitFor();
    await guestPage.getByRole("button", { name: "Enviar resposta" }).click();
    await guestPage.getByText("Que alegria, Convidada de Teste!").waitFor();
    await guestPage.screenshot({ path: `${OUT}/05-public-page-mobile.png`, fullPage: true });
    if (guestProblems.length) throw new Error(guestProblems.join("; "));
    await guestContext.close();
    const guests = await api(page, "GET", "/guests");
    if (guests[0].rsvp_status !== "confirmed") throw new Error(`guest is ${guests[0].rsvp_status}`);
  });

  await check("the audit log recorded the changes", async () => {
    await page.goto(`${BASE}/historico`);
    await page.getByRole("heading", { name: "Histórico" }).waitFor();
    await page.getByText("Teste de Navegador").first().waitFor();
  });

  await check("no exception, console error or 5xx during the flow", async () => {
    if (problems.length) throw new Error(problems.join("; "));
  });
  await context.close();
}

async function demoWedding(browser) {
  console.log("\nThe seeded demo wedding, screen by screen");
  if (!DEMO.email || !DEMO.password) {
    note("skipped: set E2E_DEMO_EMAIL and E2E_DEMO_PASSWORD (see apps/api/db/seeds.rb)");
    return;
  }
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 }, locale: "pt-BR", timezoneId: "America/Sao_Paulo" });
  const page = await context.newPage();
  const problems = watch(page);

  await check("login", async () => {
    await page.goto(`${BASE}/entrar`);
    await page.getByLabel("E-mail").fill(DEMO.email);
    await page.getByLabel("Senha").fill(DEMO.password);
    await page.getByRole("button", { name: "Entrar" }).click();
    await page.getByRole("heading", { name: "Painel" }).waitFor();
  });

  const contracts = await api(page, "GET", "/contracts").catch(() => []);
  const accounts = await api(page, "GET", "/accounts").catch(() => []);
  // The account that has investments inside shows the most of its page.
  const account = accounts.find((item) => item.invested_cents > 0) ?? accounts[0];
  const screens = [
    ["/", "Painel"],
    ["/mensal", "Controle mensal"],
    ["/contratos", "Contratos"],
    ["/orcamento", "Orçamento"],
    contracts[0] && [`/contratos/${contracts[0].id}`, contracts[0].vendor_name],
    ["/contas", "Contas"],
    account && [`/contas/${account.id}`, account.name],
    ["/convidados", "Convidados"],
    ["/historico", "Histórico"],
    ["/configuracoes", "Configurações"],
  ].filter(Boolean);

  for (const [path, heading] of screens) {
    const before = problems.length;
    await check(`${path} renders "${heading}"`, async () => {
      await page.goto(`${BASE}${path}`);
      await page.getByRole("heading", { name: heading, level: 1 }).waitFor();
      await page.waitForLoadState("networkidle");
      if (await page.getByText("Tentar de novo").count()) throw new Error("a query failed on this screen");
      if (problems.length > before) throw new Error(problems.slice(before).join("; "));
    });
    await shot(page, `demo${path === "/" ? "-painel" : path.replaceAll("/", "-")}`);
  }

  await page.setViewportSize({ width: 375, height: 812 });
  for (const [path, heading, name] of [
    ["/", "Painel", "painel"],
    ["/mensal", "Controle mensal", "mensal"],
    ["/contratos", "Contratos", "contratos"],
    ["/orcamento", "Orçamento", "orcamento"],
  ]) {
    await check(`${path} fits a phone without horizontal scroll`, async () => {
      await page.goto(`${BASE}${path}`);
      await page.getByRole("heading", { name: heading, level: 1 }).waitFor();
      await page.waitForLoadState("networkidle");
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      if (overflow > 1) throw new Error(`page is ${overflow}px wider than the screen`);
      // Money is never cut short: no figure may be wider than the box it sits in.
      const clipped = await page.evaluate(() =>
        [...document.querySelectorAll(".tabular")].filter((node) => node.scrollWidth > node.clientWidth + 1).map((node) => node.textContent),
      );
      if (clipped.length) throw new Error(`clipped figures: ${clipped.join(" | ")}`);
    });
    await shot(page, `demo-${name}-mobile`);
  }
  await context.close();
}

await mkdir(OUT, { recursive: true });
// In development the storage signs URLs for the host's browser (localhost:9000).
// Inside the Compose network that name is this container, so point it at MinIO.
const browser = await chromium.launch({ args: ["--host-resolver-rules=MAP localhost minio"] });
try {
  await newCouple(browser);
  await demoWedding(browser);
} finally {
  await browser.close();
}

console.log(failures.length ? `\n${failures.length} check(s) failed` : "\nAll checks passed");
process.exit(failures.length ? 1 : 0);
