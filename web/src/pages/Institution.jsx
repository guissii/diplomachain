import { useEffect, useState } from "react";
import { ethers } from "ethers";
import {
  REASON, STATUS, contractWith, date, documentRequest, errorMessage, fileBytes,
  queryEvents, readContract, short, signedAuth, toBase64,
} from "../lib.js";

const EMPTY = { student: "", name: "", title: "Diplôme d'ingénieur d'État", year: "2026", mention: "Bien" };
const API = import.meta.env.VITE_API_URL || "http://localhost:4000";

export default function Institution({ wallet }) {
  const [institution, setInstitution] = useState(null);
  const [form, setForm] = useState(EMPTY);
  const [file, setFile] = useState(null);
  const [hash, setHash] = useState("");
  const [busy, setBusy] = useState("");
  const [message, setMessage] = useState(null);
  const [rows, setRows] = useState([]);
  const [reasons, setReasons] = useState({});

  async function refresh() {
    if (!wallet) return;
    const id = await readContract.institutionOf(wallet.address);
    setInstitution({ id, name: id ? await readContract.institutionName(id) : "" });
    if (!id) return;
    const list = [];
    for (const event of await queryEvents("Issued")) {
      const diplomaId = event.args.id;
      if ((await readContract.diplomaInstitution(diplomaId)) !== id) continue;
      const d = await readContract.getDiploma(diplomaId);
      list.push({ id: diplomaId, d, status: Number(await readContract.statusOf(diplomaId)) });
    }
    setRows(list.reverse());
  }

  useEffect(() => void refresh(), [wallet]);

  async function onFile(e) {
    const chosen = e.target.files[0] || null;
    setFile(chosen);
    setHash(chosen ? ethers.sha256(await fileBytes(chosen)) : "");
  }

  async function submit(e) {
    e.preventDefault();
    setMessage(null);
    try {
      if (!ethers.isAddress(form.student)) throw new Error("Adresse de l'étudiant invalide.");
      if (!file) throw new Error("Choisissez le PDF du diplôme.");
      const bytes = await fileBytes(file);
      const fileHash = ethers.sha256(bytes);
      if ((await readContract.idOfHash(fileHash)) !== 0n) {
        // Laisse le contrat trancher : réémission possible après une erreur.
        await contractWith(wallet.signer).issueDiploma.staticCall(form.student, fileHash, "");
      }

      setBusy("Enregistrement off-chain…");
      const { student, ...metadata } = form;
      const res = await fetch(`${API}/api/documents`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ pdfBase64: toBase64(bytes), metadata, auth: await signedAuth(wallet.signer, "upload", fileHash) }),
      });
      const body = await res.json();
      if (!res.ok) throw new Error(body.error);

      setBusy("Transaction en cours…");
      const tx = await contractWith(wallet.signer).issueDiploma(student, fileHash, body.uri);
      const receipt = await tx.wait();
      const id = await readContract.idOfHash(fileHash);
      setMessage({ ok: true, text: `Diplôme n° ${id} émis au bloc ${receipt.blockNumber} (gas ${receipt.gasUsed}).`, tx: tx.hash });
      await refresh();
    } catch (error) {
      setMessage({ ok: false, text: errorMessage(error) });
    } finally {
      setBusy("");
    }
  }

  async function revoke(id) {
    setMessage(null);
    try {
      setBusy("Révocation en cours…");
      const tx = await contractWith(wallet.signer).revokeDiploma(id, Number(reasons[id] || 1));
      await tx.wait();
      setMessage({ ok: true, text: `Diplôme n° ${id} révoqué.`, tx: tx.hash });
      await refresh();
    } catch (error) {
      setMessage({ ok: false, text: errorMessage(error) });
    } finally {
      setBusy("");
    }
  }

  async function erase(row) {
    if (!window.confirm(`Effacer définitivement les données nominatives du diplôme n° ${row.id} ?`)) return;
    try {
      await documentRequest(wallet.signer, row.d.metadataURI, "DELETE");
      setMessage({ ok: true, text: `Données off-chain du diplôme n° ${row.id} effacées.` });
    } catch (error) {
      setMessage({ ok: false, text: errorMessage(error) });
    }
  }

  const field = (key, label, extra = {}) => (
    <label>
      {label}
      <input required value={form[key]} onChange={(e) => setForm({ ...form, [key]: e.target.value })} {...extra} />
    </label>
  );

  if (!wallet) return <p className="card">Connectez le wallet de l'institution.</p>;
  if (!institution) return <p className="muted">Chargement…</p>;
  if (!institution.id) return <p className="alert">Le compte {short(wallet.address)} n'est pas un émetteur autorisé.</p>;

  return (
    <section>
      <h1>Espace institution — {institution.name}</h1>
      <form className="card grid" onSubmit={submit}>
        <label className="wide">
          PDF du diplôme
          <input type="file" accept="application/pdf" onChange={onFile} />
        </label>
        {hash && <p className="wide muted break">SHA-256 (calculé localement) : <code>{hash}</code></p>}
        {field("student", "Adresse de l'étudiant", { placeholder: "0x…" })}
        {field("name", "Nom du diplômé (off-chain)")}
        {field("title", "Intitulé (off-chain)")}
        {field("year", "Année (off-chain)", { inputMode: "numeric" })}
        {field("mention", "Mention (off-chain)")}
        <div>
          <button disabled={!!busy}>{busy || "Émettre le diplôme"}</button>
        </div>
      </form>

      {message && (
        <p className={message.ok ? "success" : "alert"}>
          {message.text}
          {message.tx && <><br /><code className="break">{message.tx}</code></>}
        </p>
      )}

      <h2>Diplômes émis ({rows.length})</h2>
      <table>
        <thead>
          <tr><th>N°</th><th>Étudiant</th><th>Date</th><th>Statut</th><th>Actions</th></tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={String(row.id)}>
              <td>{String(row.id)}</td>
              <td><code>{short(row.d.student)}</code></td>
              <td>{date(row.d.issuedAt)}</td>
              <td><span className={`badge s${row.status}`}>{STATUS[row.status]}</span></td>
              <td className="actions">
                {row.d.revokedAt === 0n && (
                  <>
                    <select aria-label="Motif" value={reasons[row.id] || 1} onChange={(e) => setReasons({ ...reasons, [row.id]: e.target.value })}>
                      {REASON.slice(1).map((r, i) => <option key={r} value={i + 1}>{r}</option>)}
                    </select>
                    <button className="danger" disabled={!!busy} onClick={() => revoke(row.id)}>Révoquer</button>
                  </>
                )}
                <button className="ghost" onClick={() => erase(row)}>Effacer (RGPD)</button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}
