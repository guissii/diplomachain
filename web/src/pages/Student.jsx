import { useEffect, useState } from "react";
import { QRCodeCanvas } from "qrcode.react";
import { STATUS, date, documentRequest, errorMessage, readContract, short } from "../lib.js";

export default function Student({ wallet }) {
  const [items, setItems] = useState(null);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!wallet) return;
    (async () => {
      try {
        const list = [];
        for (const id of await readContract.diplomasOf(wallet.address)) {
          const d = await readContract.getDiploma(id);
          const item = {
            id: String(id),
            d,
            status: Number(await readContract.statusOf(id)),
            institution: await readContract.institutionName(await readContract.diplomaInstitution(id)),
          };
          try {
            Object.assign(item, await documentRequest(wallet.signer, d.metadataURI));
          } catch (e) {
            item.unavailable = e.message;
          }
          list.push(item);
        }
        setItems(list);
      } catch (e) {
        setError(errorMessage(e));
      }
    })();
  }, [wallet]);

  if (!wallet) return <p className="card">Connectez votre wallet pour voir vos diplômes.</p>;
  if (error) return <p className="alert">{error}</p>;
  if (!items) return <p className="muted">Chargement…</p>;

  return (
    <section>
      <h1>Mes diplômes</h1>
      <p className="muted break">Adresse : <code>{wallet.address}</code></p>
      {items.length === 0 && <p className="card">Aucun diplôme pour ce compte.</p>}
      {items.map((item) => {
        const link = `${window.location.origin}/#/verify?id=${item.id}`;
        return (
          <article className="card diploma" key={item.id}>
            <div>
              <h2>{item.metadata?.title || `Diplôme n° ${item.id}`}</h2>
              <span className={`badge s${item.status}`}>{STATUS[item.status]}</span>
              <dl>
                {item.metadata && (
                  <>
                    <dt>Titulaire</dt><dd>{item.metadata.name}</dd>
                    <dt>Année</dt><dd>{item.metadata.year}</dd>
                    <dt>Mention</dt><dd>{item.metadata.mention}</dd>
                  </>
                )}
                <dt>Institution</dt><dd>{item.institution}</dd>
                <dt>Émetteur</dt><dd><code>{short(item.d.issuer)}</code></dd>
                <dt>Émis le</dt><dd>{date(item.d.issuedAt)}</dd>
              </dl>
              {item.unavailable && <p className="muted">Données off-chain : {item.unavailable}</p>}
              {item.pdfBase64 && (
                <a className="button" download={`diplome-${item.id}.pdf`} href={`data:application/pdf;base64,${item.pdfBase64}`}>
                  Télécharger le PDF
                </a>
              )}
            </div>
            <figure>
              <QRCodeCanvas value={link} size={170} marginSize={2} />
              <figcaption><a href={link}>Lien de vérification</a></figcaption>
            </figure>
          </article>
        );
      })}
    </section>
  );
}
