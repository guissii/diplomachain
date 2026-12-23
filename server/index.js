// Stockage off-chain : métadonnées nominatives + PDF, accès réservé par signature.
require("dotenv").config({ quiet: true });
const express = require("express");
const cors = require("cors");
const crypto = require("crypto");
const fs = require("fs");
const path = require("path");
const { ethers } = require("ethers");

const PORT = Number(process.env.PORT || 4000);
const PUBLIC_URL = process.env.PUBLIC_URL || `http://localhost:${PORT}`;
const RPC_URL = process.env.RPC_URL || "http://127.0.0.1:8545";
const DATA_DIR = path.join(__dirname, "data");
const WINDOW_MS = 5 * 60 * 1000;

fs.mkdirSync(DATA_DIR, { recursive: true });

function registry() {
  const file = path.join(__dirname, "..", "web", "src", "contract.json");
  const { address, abi } = JSON.parse(fs.readFileSync(file, "utf8"));
  return new ethers.Contract(address, abi, new ethers.JsonRpcProvider(RPC_URL));
}

/** Vérifie la signature `DiplomaChain:<action>:<cible>:<horodatage>` et retourne l'adresse. */
function signer(action, target, { address, signature, timestamp }) {
  if (!address || !signature || !timestamp) throw new HttpError(401, "Signature requise");
  if (Math.abs(Date.now() - Number(timestamp)) > WINDOW_MS) throw new HttpError(401, "Signature expirée");
  let recovered;
  try {
    recovered = ethers.verifyMessage(`DiplomaChain:${action}:${target}:${timestamp}`, signature);
  } catch {
    throw new HttpError(401, "Signature invalide");
  }
  if (recovered.toLowerCase() !== String(address).toLowerCase()) throw new HttpError(401, "Signature invalide");
  return recovered;
}

class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

const authFrom = (req) => ({
  address: req.get("x-address"),
  signature: req.get("x-signature"),
  timestamp: req.get("x-timestamp"),
});

function load(id) {
  if (!/^[0-9a-f]{32}$/.test(id)) throw new HttpError(404, "Document introuvable");
  const file = path.join(DATA_DIR, `${id}.json`);
  if (!fs.existsSync(file)) throw new HttpError(404, "Document introuvable ou effacé");
  return { file, doc: JSON.parse(fs.readFileSync(file, "utf8")) };
}

/** Rôle de l'appelant sur un document : "institution", "student" ou refus. */
async function roleFor(address, id, doc) {
  const contract = registry();
  const institution = await contract.institutionOf(address);
  if (institution !== 0n && institution === BigInt(doc.institutionId)) return "institution";
  const diplomaId = await contract.idOfHash(doc.hash);
  if (diplomaId !== 0n) {
    const d = await contract.getDiploma(diplomaId);
    if (d.student === address && d.metadataURI.endsWith(`/${id}`)) return "student";
  }
  throw new HttpError(403, "Accès refusé");
}

const app = express();
app.use(cors());
app.use(express.json({ limit: "8mb" }));

const route = (handler) => (req, res, next) => handler(req, res).catch(next);

app.post("/api/documents", route(async (req, res) => {
  const { pdfBase64, metadata, auth } = req.body || {};
  const pdf = Buffer.from(String(pdfBase64 || ""), "base64");
  if (pdf.subarray(0, 5).toString() !== "%PDF-") throw new HttpError(400, "Le fichier doit être un PDF");

  const hash = ethers.sha256(pdf);
  const address = signer("upload", hash, auth || {});
  const institutionId = await registry().institutionOf(address);
  if (institutionId === 0n) throw new HttpError(403, "Émetteur non autorisé");

  const clean = {};
  for (const key of ["name", "title", "year", "mention"]) {
    clean[key] = String(metadata?.[key] ?? "").trim().slice(0, 120);
    if (!clean[key]) throw new HttpError(400, `Champ manquant : ${key}`);
  }

  const id = crypto.randomBytes(16).toString("hex");
  const doc = { hash, institutionId: Number(institutionId), metadata: clean, pdfBase64 };
  fs.writeFileSync(path.join(DATA_DIR, `${id}.json`), JSON.stringify(doc));
  res.status(201).json({ uri: `${PUBLIC_URL}/api/documents/${id}`, hash });
}));

app.get("/api/documents/:id", route(async (req, res) => {
  const { id } = req.params;
  const address = signer("read", id, authFrom(req));
  const { doc } = load(id);
  await roleFor(address, id, doc);
  res.json({ metadata: doc.metadata, pdfBase64: doc.pdfBase64 });
}));

// Droit à l'effacement : supprime les données nominatives, l'empreinte reste on-chain.
app.delete("/api/documents/:id", route(async (req, res) => {
  const { id } = req.params;
  const address = signer("erase", id, authFrom(req));
  const { file, doc } = load(id);
  if ((await roleFor(address, id, doc)) !== "institution") throw new HttpError(403, "Réservé à l'institution");
  fs.unlinkSync(file);
  res.status(204).end();
}));

app.use((err, _req, res, _next) => {
  const status = err.status || 500;
  if (status === 500) console.error(err);
  res.status(status).json({ error: status === 500 ? "Erreur interne" : err.message });
});

app.listen(PORT, () => console.log(`Stockage off-chain : ${PUBLIC_URL}`));
