// Scénario complet et reproductible : tests, déploiement, parcours dans Chrome, captures d'écran.
//   npm run demo
const { spawn, spawnSync } = require("child_process");
const fs = require("fs");
const path = require("path");
const { chromium } = require("playwright-core");

const ROOT = path.join(__dirname, "..");
const SHOTS = path.join(ROOT, "docs", "captures");
const SAMPLES = path.join(ROOT, "samples");
const WEB = "http://localhost:5173";
const STUDENT1 = "0x3C44CdDdB6a900fa2b585dd299e03d12FA4293BC";
const STUDENT2 = "0x15d34AAf54267DB7D7c367839AAf71A00a2C6A65";

const clean = (text) => text.replace(/\x1b\[[0-9;]*m/g, "").replace(/\r/g, "");
const children = [];
const logs = {};

function run(command) {
  const result = spawnSync(command, { cwd: ROOT, shell: true, encoding: "utf8", env: { ...process.env, FORCE_COLOR: "0" } });
  const output = clean((result.stdout || "") + (result.stderr || ""));
  if (result.status !== 0) throw new Error(`${command}\n${output}`);
  return output.trim();
}

function start(name, command) {
  const child = spawn(command, { cwd: ROOT, shell: true, env: { ...process.env, FORCE_COLOR: "0" } });
  logs[name] = "";
  for (const stream of [child.stdout, child.stderr]) stream.on("data", (d) => (logs[name] += clean(String(d))));
  children.push(child);
}

function stopAll() {
  for (const child of children) {
    if (process.platform === "win32") spawnSync("taskkill", ["/pid", String(child.pid), "/t", "/f"]);
    else child.kill();
  }
}

async function waitFor(url, options) {
  for (let i = 0; i < 120; i++) {
    try {
      await fetch(url, options);
      return;
    } catch {
      await new Promise((r) => setTimeout(r, 500));
    }
  }
  throw new Error(`Service injoignable : ${url}`);
}

const escape = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;");

/** Image d'une sortie de terminal réelle (rendu HTML du texte produit par la commande). */
async function terminal(browser, file, command, output) {
  const page = await browser.newPage({ viewport: { width: 1100, height: 100 }, deviceScaleFactor: 1.5 });
  await page.setContent(`<body style="margin:0;background:#0c0c0c"><pre style="margin:0;padding:18px 22px;color:#e5e5e5;font:13px/1.45 Consolas,monospace;white-space:pre-wrap"><span style="color:#4ade80">PS diplomachain&gt;</span> ${escape(command)}\n\n${escape(output)}</pre></body>`);
  await page.screenshot({ path: path.join(SHOTS, file), fullPage: true });
  await page.close();
}

/** Diplômes fictifs, marqués SPÉCIMEN. */
async function specimen(browser, file, { name, title, year, mention }) {
  const page = await browser.newPage();
  await page.setContent(`<body style="margin:0;font-family:Georgia,serif;color:#16233a">
    <div style="margin:30px;border:6px double #16233a;height:640px;text-align:center;padding:40px;position:relative">
      <div style="position:absolute;top:270px;left:0;right:0;font:700 90px sans-serif;color:#dc262622;transform:rotate(-18deg)">SPÉCIMEN</div>
      <p>Établissement de démonstration — ENSA Fès (démo)</p>
      <h1 style="font-size:38px">${title}</h1><p>décerné à</p><h2 style="font-size:30px">${name}</h2>
      <p>Année ${year} — Mention : ${mention}</p>
      <p style="margin-top:120px;font-size:12px">Document fictif généré pour le projet Blockchain. Aucune valeur officielle.</p>
    </div></body>`);
  await page.pdf({ path: path.join(SAMPLES, file), format: "A4", landscape: true, printBackground: true });
  await page.close();
}

async function main() {
  fs.mkdirSync(SHOTS, { recursive: true });
  fs.mkdirSync(SAMPLES, { recursive: true });
  fs.rmSync(path.join(ROOT, "server", "data"), { recursive: true, force: true });
  const browser = await chromium.launch({ channel: "chrome" });

  console.log("1. Compilation, tests, couverture, gas");
  await terminal(browser, "t01-compilation.png", "npx hardhat compile --force", run("npx hardhat compile --force"));
  await terminal(browser, "t02-tests.png", "npm test", run("npm test"));
  await terminal(browser, "t03-couverture.png", "npm run coverage", run("npm run coverage").split("\n").slice(-11).join("\n"));
  process.env.REPORT_GAS = "1";
  const gas = run("npm test");
  delete process.env.REPORT_GAS;
  await terminal(browser, "t04-gas.png", '$env:REPORT_GAS="1"; npm test', gas.slice(gas.lastIndexOf("\n", gas.indexOf("···")) + 1));

  console.log("2. Nœud, déploiement, serveur, dApp");
  start("node", "npx hardhat node");
  await waitFor("http://127.0.0.1:8545", { method: "POST" });
  const deployment = run("npm run deploy:local");
  await terminal(browser, "t05-noeud.png", "npm run node", logs.node.split("\n").slice(0, 24).join("\n"));
  await terminal(browser, "t06-deploiement.png", "npm run deploy:local", deployment);
  start("server", "node server/index.js");
  start("web", "npm --prefix web run dev");
  await waitFor("http://localhost:4000/api/documents/x");
  await waitFor(WEB);

  const amina = { name: "Amina EXEMPLE", title: "Diplôme d'ingénieur d'État", year: "2026", mention: "Bien" };
  const youssef = { name: "Youssef TEST", title: "Diplôme d'ingénieur d'État", year: "2026", mention: "Assez bien" };
  await specimen(browser, "diplome-amina.pdf", amina);
  await specimen(browser, "diplome-youssef.pdf", youssef);
  await specimen(browser, "diplome-amina-falsifie.pdf", { ...amina, mention: "Très bien" });
  const pdf = (name) => path.join(SAMPLES, name);

  console.log("3. Parcours dans le navigateur");
  const context = await browser.newContext({ viewport: { width: 1200, height: 820 }, deviceScaleFactor: 1.25, locale: "fr-FR" });
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("dialog", (d) => d.accept(d.type() === "prompt" ? "1" : undefined));

  const open = async (hash) => {
    await page.goto("about:blank");
    await page.goto(`${WEB}/#/${hash}`);
    await page.waitForSelector("main h1, main p.card, main p.alert");
  };
  const see = (text) => page.getByText(text, { exact: false }).first().waitFor({ timeout: 30000 });
  const shot = async (file) => {
    await page.waitForTimeout(400);
    await page.screenshot({ path: path.join(SHOTS, file), fullPage: true });
    console.log("   capture", file);
  };
  const inputs = () => page.locator('input[type="file"]');

  await open("verify");
  await shot("01-accueil-verification.png");

  await open("admin?compte=0");
  await see("Actif");
  await shot("02-administration.png");

  async function issue(file, student, data, screenshots) {
    await open("institution?compte=1");
    await page.locator("form").waitFor();
    await inputs().setInputFiles(pdf(file));
    await page.getByLabel("Adresse de l'étudiant").fill(student);
    await page.getByLabel("Nom du diplômé").fill(data.name);
    await page.getByLabel("Mention").fill(data.mention);
    if (screenshots) await shot("03-emission-formulaire.png");
    await page.getByRole("button", { name: "Émettre le diplôme" }).click();
    await see("émis au bloc");
    await page.locator("tbody tr").first().waitFor();
    if (screenshots) await shot("04-emission-reussie.png");
  }
  await issue("diplome-amina.pdf", STUDENT1, amina, true);
  await issue("diplome-youssef.pdf", STUDENT2, youssef, false);

  // Double émission du même PDF : refusée.
  await inputs().setInputFiles(pdf("diplome-youssef.pdf"));
  await page.getByLabel("Adresse de l'étudiant").fill(STUDENT2);
  await page.getByLabel("Nom du diplômé").fill(youssef.name);
  await page.getByRole("button", { name: "Émettre le diplôme" }).click();
  await see("déjà ancré");
  await shot("05-erreur-double-emission.png");

  await open("student?compte=2");
  await see("Télécharger le PDF");
  await shot("06-espace-etudiant-qr.png");
  const qr = await page.locator("canvas").first().evaluate((c) => c.toDataURL("image/png"));
  fs.writeFileSync(path.join(SAMPLES, "qr-diplome-1.png"), Buffer.from(qr.split(",")[1], "base64"));

  await open("verify");
  await inputs().nth(0).setInputFiles(pdf("diplome-amina.pdf"));
  await see("Diplôme authentique");
  await shot("07-verification-valide.png");

  await open("verify");
  await inputs().nth(0).setInputFiles(pdf("diplome-amina-falsifie.pdf"));
  await see("Diplôme invalide");
  await shot("08-verification-falsifie.png");

  await open("verify");
  await inputs().nth(1).setInputFiles(path.join(SAMPLES, "qr-diplome-1.png"));
  await see("Enregistrement trouvé");
  await shot("09-verification-qr.png");
  await inputs().nth(0).setInputFiles(pdf("diplome-amina.pdf"));
  await see("Diplôme authentique");
  await shot("10-qr-puis-pdf.png");

  await open("institution?compte=1");
  const row = page.locator("tbody tr").filter({ has: page.locator("td:first-child", { hasText: /^1$/ }) });
  await row.getByLabel("Motif").selectOption("2");
  await row.getByRole("button", { name: "Révoquer" }).click();
  await see("Diplôme n° 1 révoqué");
  await row.getByText("Révoqué", { exact: true }).waitFor();
  await shot("11-revocation.png");

  await open("verify");
  await inputs().nth(0).setInputFiles(pdf("diplome-amina.pdf"));
  await see("Diplôme révoqué");
  await shot("12-verification-revoque.png");

  await open("institution?compte=2");
  await see("n'est pas un émetteur autorisé");
  await shot("13-acces-refuse.png");

  // Clé volée puis rotation.
  await open("admin?compte=0");
  await see("Actif");
  await page.getByRole("button", { name: "Clé volée" }).click();
  await see("Clé déclarée compromise");
  await page.getByLabel("Adresse émettrice").fill("0x90F79bf6EB2c4f870365E785982E1f101E93b906");
  await page.getByRole("button", { name: "Autoriser" }).click();
  await see("Émetteur autorisé");
  await see("Compromise");
  await shot("14-rotation-cle.png");

  await open("verify");
  await inputs().nth(0).setInputFiles(pdf("diplome-youssef.pdf"));
  await see("Clé compromise");
  await shot("15-verification-cle-compromise.png");

  await open("history");
  await see("Émission");
  await shot("16-historique.png");

  await page.setViewportSize({ width: 390, height: 844 });
  await open("verify?id=2");
  await see("Enregistrement trouvé").catch(() => see("Diplôme révoqué"));
  await shot("17-mobile.png");

  console.log("4. Contrôle d'accès du stockage off-chain");
  const probe = fs.readdirSync(path.join(ROOT, "server", "data"))[0].replace(".json", "");
  const res = await fetch(`http://localhost:4000/api/documents/${probe}`);
  await terminal(browser, "t07-serveur-acces-refuse.png", `curl.exe -i http://localhost:4000/api/documents/${probe}`,
    `HTTP/1.1 ${res.status} ${res.statusText}\n\n${await res.text()}`);
  await terminal(browser, "t08-transactions-noeud.png", "npm run node   # extrait des transactions",
    logs.node.split(/(?=eth_sendTransaction)/).slice(1).slice(-5).map((b) => b.split("\n").slice(0, 8).join("\n").trim()).join("\n\n"));

  if (errors.length) throw new Error(`Erreurs JavaScript : ${errors.join(" | ")}`);
  await browser.close();
  console.log("Scénario terminé sans erreur.");
}

main()
  .catch((error) => {
    console.error(error);
    console.error((logs.server || "").slice(-2000));
    process.exitCode = 1;
  })
  .finally(() => {
    stopAll();
    setTimeout(() => process.exit(), 1000);
  });
