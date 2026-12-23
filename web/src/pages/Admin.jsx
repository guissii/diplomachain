import { useEffect, useState } from "react";
import { ethers } from "ethers";
import { contractWith, errorMessage, queryEvents, readContract } from "../lib.js";

export default function Admin({ wallet }) {
  const [owner, setOwner] = useState("");
  const [institutions, setInstitutions] = useState([]);
  const [issuers, setIssuers] = useState([]);
  const [name, setName] = useState("");
  const [address, setAddress] = useState("");
  const [institutionId, setInstitutionId] = useState("1");
  const [message, setMessage] = useState(null);

  async function refresh() {
    setOwner(await readContract.owner());
    const count = Number(await readContract.institutionCount());
    setInstitutions(await Promise.all(
      Array.from({ length: count }, async (_, i) => ({ id: i + 1, name: await readContract.institutionName(i + 1) })),
    ));
    const known = [...new Set((await queryEvents("IssuerAdded")).map((e) => e.args.issuer))];
    setIssuers(await Promise.all(known.map(async (a) => ({
      address: a,
      institution: Number(await readContract.institutionOf(a)),
      compromised: (await readContract.compromisedSince(a)) !== 0n,
    }))));
  }

  useEffect(() => void refresh(), []);

  async function send(label, call) {
    setMessage(null);
    try {
      await (await call(contractWith(wallet.signer))).wait();
      setMessage({ ok: true, text: label });
      await refresh();
    } catch (e) {
      setMessage({ ok: false, text: errorMessage(e) });
    }
  }

  function compromise(issuer) {
    const answer = window.prompt("Depuis combien d'heures la clé est-elle considérée volée ?", "1");
    const hours = Number(answer);
    if (answer === null || !(hours >= 0)) return;
    send("Clé déclarée compromise.", async (c) => {
      const { timestamp } = await c.runner.provider.getBlock("latest");
      return c.reportCompromised(issuer, timestamp - Math.round(hours * 3600));
    });
  }

  const isOwner = wallet && wallet.address === owner;

  return (
    <section>
      <h1>Administration des émetteurs</h1>
      <p className="muted break">Administrateur (Ownable) : <code>{owner}</code></p>
      {!isOwner && <p className="card">Connectez le compte administrateur pour modifier la liste.</p>}

      {isOwner && (
        <div className="card grid">
          <label>Nouvelle institution<input value={name} onChange={(e) => setName(e.target.value)} /></label>
          <div><button onClick={() => send("Institution ajoutée.", (c) => c.registerInstitution(name))}>Enregistrer</button></div>
          <label>Adresse émettrice<input value={address} placeholder="0x…" onChange={(e) => setAddress(e.target.value)} /></label>
          <label>
            Institution
            <select value={institutionId} onChange={(e) => setInstitutionId(e.target.value)}>
              {institutions.map((i) => <option key={i.id} value={i.id}>{i.name}</option>)}
            </select>
          </label>
          <div>
            <button onClick={() => ethers.isAddress(address)
              ? send("Émetteur autorisé.", (c) => c.addIssuer(address, institutionId))
              : setMessage({ ok: false, text: "Adresse invalide." })}>
              Autoriser
            </button>
          </div>
        </div>
      )}

      {message && <p className={message.ok ? "success" : "alert"}>{message.text}</p>}

      <h2>Émetteurs</h2>
      <table>
        <thead><tr><th>Adresse</th><th>Institution</th><th>État</th><th>Actions</th></tr></thead>
        <tbody>
          {issuers.map((i) => (
            <tr key={i.address}>
              <td><code>{i.address}</code></td>
              <td>{institutions.find((x) => x.id === i.institution)?.name || "—"}</td>
              <td>
                <span className={`badge s${i.compromised ? 3 : i.institution ? 1 : 0}`}>
                  {i.compromised ? "Compromise" : i.institution ? "Actif" : "Retiré"}
                </span>
              </td>
              <td className="actions">
                {isOwner && i.institution > 0 && (
                  <button className="ghost" onClick={() => send("Émetteur retiré.", (c) => c.removeIssuer(i.address))}>Retirer</button>
                )}
                {isOwner && !i.compromised && (
                  <button className="danger" onClick={() => compromise(i.address)}>Clé volée</button>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}
