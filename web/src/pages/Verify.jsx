import { useEffect, useRef, useState } from "react";
import { Html5Qrcode } from "html5-qrcode";
import { REASON, STATUS, date, errorMessage, hashFile, readContract } from "../lib.js";

/** Extrait l'identifiant d'un lien de vérification contenu dans un QR code. */
function idFromQr(text) {
  return text.match(/[?&]id=(\d+)/)?.[1] || null;
}

async function lookup(id, hash) {
  const diplomaId = id ? BigInt(id) : await readContract.idOfHash(hash);
  if (diplomaId === 0n) return { verdict: "invalid" };

  if (hash) {
    const res = await readContract.verify(diplomaId, hash);
    if (res.status === 0n) return { verdict: "invalid", id: diplomaId };
  } else if ((await readContract.statusOf(diplomaId)) === 0n) {
    return { verdict: "invalid", id: diplomaId };
  }

  const d = await readContract.getDiploma(diplomaId);
  const status = Number(await readContract.statusOf(diplomaId));
  const institution = await readContract.institutionName(await readContract.diplomaInstitution(diplomaId));
  // Sans le PDF, on ne prouve rien sur le document présenté : on affiche seulement le registre.
  const verdict = status !== 1 ? "revoked" : hash ? "valid" : "record";
  return { verdict, id: diplomaId, d, status, institution };
}

const BANNERS = {
  valid: ["✅", "Diplôme authentique", "Le PDF est identique à celui ancré par l'institution."],
  invalid: ["❌", "Diplôme invalide", "Aucun enregistrement ne correspond : document modifié, faux ou identifiant erroné."],
  revoked: ["⚠️", "Diplôme révoqué", "Ce diplôme a été enregistré puis n'est plus reconnu."],
  record: ["ℹ️", "Enregistrement trouvé — déposez le PDF", "Le registre connaît ce diplôme, mais le document présenté n'est pas encore contrôlé."],
};

export default function Verify({ params }) {
  const [id, setId] = useState(params.get("id") || "");
  const [hash, setHash] = useState("");
  const [result, setResult] = useState(null);
  const [error, setError] = useState("");
  const [scanning, setScanning] = useState(false);
  const scanner = useRef(null);

  async function run(nextId, nextHash) {
    setError("");
    setResult(null);
    if (!nextId && !nextHash) return;
    try {
      setResult(await lookup(nextId, nextHash));
    } catch (e) {
      setError(`Vérification impossible : ${errorMessage(e)}`);
    }
  }

  useEffect(() => {
    const fromLink = params.get("id") || "";
    setId(fromLink);
    if (fromLink) run(fromLink, "");
  }, [params]);

  async function onPdf(e) {
    const file = e.target.files[0];
    if (!file) return;
    const h = await hashFile(file);
    setHash(h);
    run(id, h);
  }

  function onQrText(text) {
    const found = idFromQr(text);
    if (!found) return setError("Ce QR code n'est pas un lien de vérification DiplomaChain.");
    setId(found);
    run(found, hash);
  }

  async function onQrImage(e) {
    const file = e.target.files[0];
    if (!file) return;
    try {
      onQrText(await new Html5Qrcode("qr-reader").scanFile(file, false));
    } catch {
      setError("Aucun QR code lisible dans cette image.");
    }
  }

  async function stopCamera() {
    const current = scanner.current;
    scanner.current = null;
    setScanning(false);
    if (current?.isScanning) await current.stop();
  }

  async function startCamera() {
    setError("");
    setScanning(true);
    try {
      scanner.current = new Html5Qrcode("qr-reader");
      await scanner.current.start({ facingMode: "environment" }, { fps: 10, qrbox: 220 }, async (text) => {
        await stopCamera();
        onQrText(text);
      });
    } catch {
      setScanning(false);
      setError("Caméra indisponible : utilisez une image du QR code.");
    }
  }

  useEffect(() => () => void stopCamera(), []);

  const banner = result && BANNERS[result.verdict];

  return (
    <section>
      <h1>Vérification publique d'un diplôme</h1>
      <p className="muted">Sans compte ni wallet. Le PDF est haché dans votre navigateur et n'est jamais envoyé.</p>

      <div className="card grid">
        <label>
          PDF du diplôme
          <input type="file" accept="application/pdf" onChange={onPdf} />
        </label>
        <label>
          Identifiant (facultatif)
          <input
            inputMode="numeric"
            value={id}
            placeholder="ex. 1"
            onChange={(e) => setId(e.target.value.replace(/\D/g, ""))}
            onBlur={() => run(id, hash)}
          />
        </label>
        <label>
          Image d'un QR code
          <input type="file" accept="image/*" onChange={onQrImage} />
        </label>
        <div>
          <button className="ghost" onClick={scanning ? stopCamera : startCamera}>
            {scanning ? "Arrêter la caméra" : "Scanner avec la caméra"}
          </button>
        </div>
      </div>
      <div id="qr-reader" />

      {hash && (
        <p className="muted break">
          SHA-256 : <code>{hash}</code>
        </p>
      )}
      {error && <p className="alert">{error}</p>}

      {banner && (
        <div className={`verdict ${result.verdict}`} role="status">
          <span className="icon">{banner[0]}</span>
          <div>
            <h2>{banner[1]}</h2>
            <p>{banner[2]}</p>
            {result.d && (
              <dl>
                <dt>Identifiant</dt>
                <dd>{String(result.id)}</dd>
                <dt>Institution</dt>
                <dd>{result.institution}</dd>
                <dt>Émetteur</dt>
                <dd><code>{result.d.issuer}</code></dd>
                <dt>Date d'émission</dt>
                <dd>{date(result.d.issuedAt)}</dd>
                <dt>Statut</dt>
                <dd>{STATUS[result.status]}</dd>
                {result.d.revokedAt > 0n && (
                  <>
                    <dt>Motif</dt>
                    <dd>{REASON[Number(result.d.reason)]} ({date(result.d.revokedAt)})</dd>
                  </>
                )}
              </dl>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
