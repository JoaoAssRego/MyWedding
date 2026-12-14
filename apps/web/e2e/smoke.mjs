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
  const account = await api(page, "POST", "/accounts", { name: "Conta do casamento", kind: "savings", yield_kind: "cdi_percent", yield_rate_bps: 10000, monthly_contribution_cents: 50000 });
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
    await dialog.getByRole("button", { name: "Criar contrato" }).click();
    await page.getByRole("heading", { name: "Sabores da Serra" }).waitFor();
    const rows = page.locator("tbody tr");
    if ((await rows.count()) !== 3) throw new Error(`expected 3 installments, saw ${await rows.count()}`);
    await rows.first().getByText("R$ 3.000,00").first().waitFor();
  });
  await shot(page, "02-contract");
  const contractUrl = page.url();

  await check("paying the first installment from its row marks it as paid", async () => {
    await page.getByRole("link", { name: "Pagar" }).first().click();
    const dialog = page.getByRole("dialog");
    await dialog.getByText("R$ 3.000,00 em parcelas").waitFor();
    await shot(page, "03-payment-form");
    await dialog.getByRole("button", { name: "Registrar pagamento" }).click();
    await page.getByText("Pagamento registrado.").waitFor();
    await page.goto(contractUrl);
    await page.locator("tbody tr").first().getByText("Paga", { exact: true }).waitFor();
    await page.getByText("R$ 6.000,00").first().waitFor();
  });

  await check("the account balance went down by the payment", async () => {
    const accounts = await api(page, "GET", "/accounts");
    const balance = accounts.find((item) => item.id === account.id).balance_cents;
    if (balance !== 1700000) throw new Error(`expected 1700000 cents, got ${balance}`);
  });

  await check("a bank statement is imported and reconciled on screen", async () => {
    const today = new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo" }).format(new Date());
    const csv = `Data;Descrição;Valor\n${today};PIX SABORES DA SERRA;-3000,00\n${today};TARIFA BANCARIA;-12,90\n`;
    await page.goto(`${BASE}/extratos`);
    await page.locator('input[type="file"]').setInputFiles({ name: "extrato.csv", mimeType: "text/csv", buffer: Buffer.from(csv) });
    await page.getByRole("button", { name: "Importar extrato" }).click();
    await page.getByRole("heading", { name: "Conciliar extrato" }).waitFor();
    await page.getByText("PIX SABORES DA SERRA").waitFor();
    await shot(page, "03b-statement");
    // The payment made above is found by amount and date; the bank fee has no pair.
    await page.getByRole("button", { name: "Conciliar automaticamente" }).click();
    await page.getByText("PIX SABORES DA SERRA").waitFor({ state: "detached" });
    await page.getByText("TARIFA BANCARIA").waitFor();
    await page.getByRole("button", { name: "Ignorar" }).click();
    await page.getByText("Nenhuma linha pendente").waitFor();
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
  const imports = await api(page, "GET", "/statement_imports").catch(() => []);
  const screens = [
    ["/", "Painel"],
    ["/orcamento", "Orçamento"],
    ["/fornecedores", "Fornecedores"],
    ["/contratos", "Contratos"],
    contracts[0] && [`/contratos/${contracts[0].id}`, contracts[0].vendor_name],
    ["/parcelas", "Parcelas"],
    ["/pagamentos", "Pagamentos"],
    ["/contas", "Contas"],
    accounts[0] && [`/contas/${accounts[0].id}`, accounts[0].name],
    ["/extratos", "Extratos"],
    imports[0] && [`/extratos/${imports[0].id}`, "Conciliar extrato"],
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

  await check("the dashboard fits a phone without horizontal scroll", async () => {
    await page.setViewportSize({ width: 375, height: 812 });
    await page.goto(`${BASE}/`);
    await page.getByRole("heading", { name: "Painel" }).waitFor();
    await page.waitForLoadState("networkidle");
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    if (overflow > 1) throw new Error(`page is ${overflow}px wider than the screen`);
    // Money is never cut short: no figure may be wider than the box it sits in.
    const clipped = await page.evaluate(() =>
      [...document.querySelectorAll(".tabular")].filter((node) => node.scrollWidth > node.clientWidth + 1).map((node) => node.textContent),
    );
    if (clipped.length) throw new Error(`clipped figures: ${clipped.join(" | ")}`);
  });
  await shot(page, "demo-painel-mobile");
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
