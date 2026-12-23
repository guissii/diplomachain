import { useEffect, useState } from "react";
import { REASON, date, errorMessage, queryEvents, readProvider, short } from "../lib.js";

export default function History() {
  const [rows, setRows] = useState(null);
  const [error, setError] = useState("");

  useEffect(() => {
    (async () => {
      try {
        const events = [
          ...(await queryEvents("Issued")),
          ...(await queryEvents("Revoked")),
          ...(await queryEvents("IssuerCompromised")),
        ].sort((a, b) => b.blockNumber - a.blockNumber || b.index - a.index);
        setRows(
          await Promise.all(
            events.map(async (e) => ({
              key: `${e.transactionHash}-${e.index}`,
              block: e.blockNumber,
              time: (await readProvider.getBlock(e.blockNumber)).timestamp,
              tx: e.transactionHash,
              name: e.eventName,
              args: e.args,
            })),
          ),
        );
      } catch (e) {
        setError(errorMessage(e));
      }
    })();
  }, []);

  if (error) return <p className="alert">{error}</p>;
  if (!rows) return <p className="muted">Lecture des événements…</p>;

  const describe = ({ name, args }) => {
    if (name === "Issued") return ["Émission", `n° ${args.id} → ${short(args.student)} par ${short(args.issuer)}`, "s1"];
    if (name === "Revoked") return ["Révocation", `n° ${args.id} — ${REASON[Number(args.reason)]} par ${short(args.by)}`, "s2"];
    return ["Clé compromise", `${short(args.issuer)} depuis le ${date(args.since)}`, "s3"];
  };

  return (
    <section>
      <h1>Historique du registre</h1>
      <table>
        <thead><tr><th>Bloc</th><th>Date</th><th>Événement</th><th>Détail</th><th>Transaction</th></tr></thead>
        <tbody>
          {rows.map((row) => {
            const [label, detail, style] = describe(row);
            return (
              <tr key={row.key}>
                <td>{row.block}</td>
                <td>{date(row.time)}</td>
                <td><span className={`badge ${style}`}>{label}</span></td>
                <td>{detail}</td>
                <td><code>{short(row.tx)}</code></td>
              </tr>
            );
          })}
        </tbody>
      </table>
      {rows.length === 0 && <p className="muted">Aucun événement.</p>}
    </section>
  );
}
