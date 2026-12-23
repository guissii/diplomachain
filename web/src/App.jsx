import { useEffect, useState } from "react";
import { ethers } from "ethers";
import { CONFIG, IS_LOCAL, readProvider, short } from "./lib.js";
import Verify from "./pages/Verify.jsx";
import Institution from "./pages/Institution.jsx";
import Student from "./pages/Student.jsx";
import History from "./pages/History.jsx";
import Admin from "./pages/Admin.jsx";

const PAGES = {
  verify: ["Vérifier", Verify],
  institution: ["Institution", Institution],
  student: ["Étudiant", Student],
  history: ["Historique", History],
  admin: ["Administration", Admin],
};

/** Comptes débloqués du nœud Hardhat local, pour une démo sans MetaMask. */
const DEMO = { 0: "Administrateur", 1: "ENSA (émetteur)", 2: "Étudiant 1", 3: "Nouvelle clé ENSA", 4: "Étudiant 2" };

function parseHash() {
  const [path, query] = window.location.hash.replace(/^#\/?/, "").split("?");
  const params = new URLSearchParams(query);
  return { page: PAGES[path] ? path : "verify", params };
}

export default function App() {
  const [route, setRoute] = useState(parseHash);
  const [wallet, setWallet] = useState(null);
  const [error, setError] = useState("");

  useEffect(() => {
    const onHash = () => setRoute(parseHash());
    window.addEventListener("hashchange", onHash);
    // Mode démo : ?compte=1 dans l'URL sélectionne directement un compte local.
    const demo = parseHash().params.get("compte");
    if (IS_LOCAL && demo !== null) connectDemo(Number(demo));
    window.ethereum?.on?.("accountsChanged", () => setWallet(null));
    return () => window.removeEventListener("hashchange", onHash);
  }, []);

  async function connectDemo(index) {
    try {
      const signer = await readProvider.getSigner(index);
      setWallet({ signer, address: await signer.getAddress(), label: DEMO[index] });
      setError("");
    } catch {
      setError("Nœud local injoignable : lancez « npm run node ».");
    }
  }

  async function connectMetaMask() {
    try {
      if (!window.ethereum) throw new Error("MetaMask n'est pas installé.");
      const provider = new ethers.BrowserProvider(window.ethereum);
      await provider.send("eth_requestAccounts", []);
      const chainId = Number((await provider.getNetwork()).chainId);
      if (chainId !== CONFIG.chainId) throw new Error(`Sélectionnez le réseau ${CONFIG.chainId} dans MetaMask.`);
      const signer = await provider.getSigner();
      setWallet({ signer, address: await signer.getAddress(), label: "MetaMask" });
      setError("");
    } catch (e) {
      setError(e.message);
    }
  }

  const Page = PAGES[route.page][1];

  return (
    <>
      <header>
        <a className="brand" href="#/verify">
          🎓 DiplomaChain
        </a>
        <nav>
          {Object.entries(PAGES).map(([key, [label]]) => (
            <a key={key} href={`#/${key}`} className={key === route.page ? "active" : ""}>
              {label}
            </a>
          ))}
        </nav>
        <div className="wallet">
          {wallet ? (
            <button className="ghost" onClick={() => setWallet(null)} title="Déconnecter">
              {wallet.label} · {short(wallet.address)}
            </button>
          ) : (
            <>
              <button onClick={connectMetaMask}>MetaMask</button>
              {IS_LOCAL && (
                <select value="" onChange={(e) => connectDemo(Number(e.target.value))} aria-label="Compte de démonstration">
                  <option value="" disabled>
                    Compte démo…
                  </option>
                  {Object.entries(DEMO).map(([i, label]) => (
                    <option key={i} value={i}>
                      {label}
                    </option>
                  ))}
                </select>
              )}
            </>
          )}
        </div>
      </header>
      <main>
        {error && <p className="alert">{error}</p>}
        <Page key={wallet?.address || "anon"} wallet={wallet} params={route.params} />
      </main>
      <footer>
        Contrat <code>{CONFIG.address}</code> · chaîne {CONFIG.chainId} · aucune donnée personnelle en clair on-chain
      </footer>
    </>
  );
}
