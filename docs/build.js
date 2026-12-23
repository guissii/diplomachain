// Génère le rapport, le dossier de conception (J1) et la présentation :  node docs/build.js
const fs = require("fs");
const path = require("path");
const d = require("docx");
const Pptx = require("pptxgenjs");
const { chromium } = require("playwright-core");

const DOCS = __dirname;
const ROOT = path.join(DOCS, "..");
const shot = (name) => path.join(DOCS, "captures", name);
const read = (file) => fs.readFileSync(path.join(ROOT, file), "utf8").replace(/\r/g, "");
const MEMBERS = ["GUISSI Mohammed", "[Nom du membre 2]", "[Nom du membre 3]", "[Nom du membre 4]"];

/* ------------------------------------------------------------ Schéma d'architecture */
async function diagram() {
  const box = (x, y, w, h, title, sub, fill = "#fff", ink = "#16233a") =>
    `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="10" fill="${fill}" stroke="#1d4ed8" stroke-width="2"/>
     <text x="${x + w / 2}" y="${y + h / 2 - 4}" text-anchor="middle" font-size="17" font-weight="700" fill="${ink}">${title}</text>
     <text x="${x + w / 2}" y="${y + h / 2 + 18}" text-anchor="middle" font-size="12.5" fill="${ink}">${sub}</text>`;
  const arrow = (x1, y1, x2, y2, label, lx, ly) =>
    `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="#334155" stroke-width="2" marker-end="url(#a)"/>
     <text x="${lx}" y="${ly}" text-anchor="middle" font-size="12" fill="#334155">${label}</text>`;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="900" height="500" font-family="Segoe UI, sans-serif">
    <defs><marker id="a" markerWidth="10" markerHeight="8" refX="9" refY="4" orient="auto"><path d="M0,0 L10,4 L0,8 z" fill="#334155"/></marker></defs>
    ${box(30, 20, 230, 70, "PDF du diplôme", "reste sur le poste de l'utilisateur")}
    ${box(640, 20, 230, 70, "Empreinte SHA-256", "32 octets")}
    ${box(30, 210, 260, 90, "Serveur off-chain", "PDF + nom, intitulé, année, mention")}
    ${box(600, 190, 270, 130, "DiplomaRegistry", "empreinte, émetteur, dates, statut", "#0f1e3d", "#fff")}
    ${box(230, 400, 440, 80, "dApp React + ethers.js", "Institution · Étudiant · Vérificateur · Historique · Administration", "#eff6ff")}
    ${arrow(260, 55, 636, 55, "SHA-256 calculé dans le navigateur", 450, 45)}
    ${arrow(755, 90, 740, 186, "ancrage (transaction)", 820, 145)}
    ${arrow(145, 90, 155, 206, "dépôt signé", 105, 150)}
    ${arrow(280, 400, 180, 304, "accès signé", 180, 365)}
    ${arrow(620, 400, 720, 324, "lecture / écriture", 740, 370)}
    ${arrow(294, 255, 596, 255, "contrôle des droits (lecture du contrat)", 445, 245)}
  </svg>`;
  const browser = await chromium.launch({ channel: "chrome" });
  const page = await browser.newPage({ viewport: { width: 900, height: 500 }, deviceScaleFactor: 2 });
  await page.setContent(`<body style="margin:0;background:#fff">${svg}</body>`);
  await page.screenshot({ path: shot("architecture.png") });
  await browser.close();
}

/* ------------------------------------------------------------ Aides docx */
const size = (file) => {
  const b = fs.readFileSync(file);
  return { w: b.readUInt32BE(16), h: b.readUInt32BE(20) };
};
const P = (text, opts = {}) =>
  new d.Paragraph({
    alignment: d.AlignmentType.JUSTIFIED,
    spacing: { after: 120, line: 264 },
    children: String(text).split("**").map((t, i) => new d.TextRun({ text: t, bold: i % 2 === 1 })),
    ...opts,
  });
const H1 = (text) => new d.Paragraph({ heading: d.HeadingLevel.HEADING_1, text });
const H2 = (text) => new d.Paragraph({ heading: d.HeadingLevel.HEADING_2, text });
const LI = (text) => P(text, { bullet: { level: 0 }, spacing: { after: 60 } });
const BREAK = () => new d.Paragraph({ children: [new d.PageBreak()] });
const CODE = (text) =>
  text.split("\n").map(
    (line) =>
      new d.Paragraph({
        shading: { fill: "F1F5F9", type: d.ShadingType.CLEAR },
        spacing: { after: 0, line: 220 },
        children: [new d.TextRun({ text: line || " ", font: "Consolas", size: 16 })],
      }),
  );
let figure = 0;
const image = (file, width, maxHeight = 640) => {
  const { w, h } = size(file);
  let width_ = width;
  let height = (width * h) / w;
  if (height > maxHeight) {
    width_ = (maxHeight * w) / h;
    height = maxHeight;
  }
  return new d.ImageRun({ type: "png", data: fs.readFileSync(file), transformation: { width: width_, height } });
};
const FIG = (name, caption, width = 500, maxHeight = 500) => [
  new d.Paragraph({ alignment: d.AlignmentType.CENTER, keepNext: true, spacing: { before: 120 }, children: [image(shot(name), width, maxHeight)] }),
  new d.Paragraph({ style: "Caption", alignment: d.AlignmentType.CENTER, text: `Figure ${++figure} — ${caption}` }),
];
const cell = (text, header, width) =>
  new d.TableCell({
    width: { size: width, type: d.WidthType.DXA },
    shading: header ? { fill: "1D4ED8", type: d.ShadingType.CLEAR } : undefined,
    margins: { top: 60, bottom: 60, left: 100, right: 100 },
    children: [new d.Paragraph({ children: String(text).split("**").map((t) => new d.TextRun({ text: t, bold: header, color: header ? "FFFFFF" : "16233A", size: 18 })) })],
  });
const TABLE = (rows, widths) => [
  new d.Table({
    width: { size: widths.reduce((a, b) => a + b), type: d.WidthType.DXA },
    columnWidths: widths,
    rows: rows.map((r, i) => new d.TableRow({ cantSplit: true, tableHeader: i === 0, children: r.map((c, j) => cell(c, i === 0, widths[j])) })),
  }),
  P(""),
];

async function save(file, children, title) {
  const doc = new d.Document({
    creator: MEMBERS[0],
    title,
    features: { updateFields: true },
    styles: {
      default: { document: { run: { font: "Calibri", size: 22 } } },
      paragraphStyles: [
        { id: "Heading1", name: "Heading 1", basedOn: "Normal", next: "Normal", quickFormat: true, run: { size: 30, bold: true, color: "0F1E3D" }, paragraph: { spacing: { before: 280, after: 160 }, keepNext: true, outlineLevel: 0 } },
        { id: "Heading2", name: "Heading 2", basedOn: "Normal", next: "Normal", quickFormat: true, run: { size: 25, bold: true, color: "1D4ED8" }, paragraph: { spacing: { before: 200, after: 100 }, keepNext: true, outlineLevel: 1 } },
        { id: "Caption", name: "Caption", basedOn: "Normal", next: "Normal", run: { size: 17, italics: true, color: "64748B" }, paragraph: { spacing: { after: 160 } } },
      ],
    },
    sections: [
      {
        properties: { page: { size: { width: 11906, height: 16838 }, margin: { top: 1134, bottom: 1134, left: 1134, right: 1134 } } },
        footers: { default: new d.Footer({ children: [new d.Paragraph({ alignment: d.AlignmentType.CENTER, children: [new d.TextRun({ children: [d.PageNumber.CURRENT], size: 18 })] })] }) },
        children,
      },
    ],
  });
  fs.writeFileSync(path.join(DOCS, file), await d.Packer.toBuffer(doc));
  console.log("écrit", file);
}

const centered = (text, sizeHalf, opts = {}) =>
  new d.Paragraph({ alignment: d.AlignmentType.CENTER, spacing: { after: 200 }, children: [new d.TextRun({ text, size: sizeHalf, ...opts })] });

/* ------------------------------------------------------------ Contenu partagé */
const ON_OFF = [
  ["Donnée", "Emplacement", "Justification"],
  ["Empreinte SHA-256 du PDF", "On-chain", "Preuve d'intégrité ; ne permet pas de reconstituer le document"],
  ["Adresse de l'étudiant", "On-chain", "Nécessaire à l'espace étudiant ; pseudonyme"],
  ["Adresse émettrice, institution", "On-chain", "Authenticité et contrôle d'accès ; personne morale"],
  ["Dates, statut, motif de révocation", "On-chain", "Horodatage et traçabilité immuables"],
  ["URI des métadonnées", "On-chain", "Identifiant aléatoire sans information"],
  ["Nom, intitulé, année, mention", "Off-chain", "Données personnelles : effaçables"],
  ["Fichier PDF", "Off-chain", "Volumineux et nominatif"],
];

/* ------------------------------------------------------------ Rapport */
async function report() {
  figure = 0;
  const contract = read("contracts/DiplomaRegistry.sol");
  const between = (from, to) => {
    const a = contract.indexOf(from);
    return contract.slice(a, contract.indexOf(to, a)).replace(/^ {4}/gm, "").trimEnd();
  };

  const c = [
    centered("Université Sidi Mohamed Ben Abdellah", 26),
    centered("École Nationale des Sciences Appliquées de Fès", 26),
    new d.Paragraph({ spacing: { before: 2200 } }),
    centered("Projet de fin de module — Technologie Blockchain", 30, { color: "1D4ED8" }),
    centered("Plateforme d'émission et de vérification de diplômes basée sur la blockchain", 48, { bold: true, color: "0F1E3D" }),
    centered("DiplomaChain — Rapport technique", 28),
    new d.Paragraph({ spacing: { before: 2000 } }),
    centered("Réalisé par", 22, { bold: true }),
    ...MEMBERS.map((m) => centered(m, 24)),
    new d.Paragraph({ spacing: { before: 600 } }),
    centered("Encadrant : Pr. Said Hraoui", 24),
    centered("Année universitaire 2026 / 2027", 22),
    BREAK(),
    new d.Paragraph({ children: [new d.TextRun({ text: "Table des matières", bold: true, size: 30 })], spacing: { after: 200 } }),
    new d.TableOfContents("Table des matières", { hyperlink: true, headingStyleRange: "1-2" }),
    BREAK(),

    H1("1. Contexte et objectifs"),
    P("La falsification de diplômes pénalise les institutions, les employeurs et les diplômés honnêtes. La vérification classique est lente, manuelle et dépend de la disponibilité de l'établissement émetteur. Une blockchain offre un registre immuable, horodaté et lisible par tous : un tiers peut contrôler l'authenticité d'un diplôme en quelques secondes, sans contacter l'école."),
    P("**DiplomaChain** ancre sur une chaîne compatible Ethereum l'empreinte SHA-256 de chaque diplôme. Le document et les données nominatives restent hors chaîne. La vérification publique ne demande ni compte ni wallet."),
    H2("1.1 Acteurs"),
    ...TABLE([
      ["Acteur", "Capacités dans la solution"],
      ["Administrateur", "Propriétaire du contrat (Ownable2Step) : institutions, clés émettrices, clés compromises, pause"],
      ["Institution", "Émettre (à l'unité, par lot ou par signature), révoquer, effacer les données off-chain"],
      ["Étudiant", "Consulter ses diplômes, télécharger le PDF, générer le QR code"],
      ["Vérificateur", "Contrôler un PDF, un identifiant ou un QR code, sans wallet"],
    ], [2200, 7400]),
    H2("1.2 Couverture des exigences"),
    ...TABLE([
      ["Réf.", "Exigence", "Réalisation"],
      ["F1", "Émission avec ancrage du hash", "issueDiploma, issueBatch ; métadonnées off-chain"],
      ["F2", "Révocation avec motif", "revokeDiploma(id, Error | Fraud | Plagiarism)"],
      ["F3", "Vérification", "verify(id, hash) : validité, émetteur, date, statut"],
      ["F4", "Contrôle d'accès, lot limité", "Liste d'émetteurs par institution ; MAX_BATCH = 50"],
      ["F5", "Événements", "Issued, Revoked, IssuerAdded, IssuerRemoved, IssuerCompromised"],
      ["F6", "Interface institution", "Upload PDF, SHA-256 dans le navigateur, transaction"],
      ["F7", "Interface étudiant", "Liste des diplômes et QR code"],
      ["F8", "Vérificateur public", "Upload PDF, image de QR ou caméra : valide / invalide / révoqué"],
      ["F9", "Historique", "Lecture des événements du contrat"],
      ["Bonus", "Signature et délégation du gas", "issueDiplomaBySig (EIP-712), testé côté contrat"],
    ], [900, 3200, 5500]),

    H1("2. Architecture"),
    P("L'architecture est hybride. La blockchain ne sert qu'à ce qu'elle fait mieux qu'une base de données : prouver qu'une information existait à une date donnée, émise par une clé autorisée, et n'a pas été modifiée."),
    ...FIG("architecture.png", "Architecture on-chain / off-chain de DiplomaChain", 600),
    H2("2.1 Choix on-chain / off-chain"),
    ...TABLE(ON_OFF, [3200, 1400, 5000]),
    H2("2.2 Pourquoi pas IPFS"),
    P("IPFS réplique les contenus et rend leur effacement impossible à garantir. Comme les URI sont publiées dans les événements, un PDF nominatif posé sur IPFS en clair serait accessible à tous. Nous avons donc choisi un serveur de l'établissement, avec contrôle d'accès par signature et suppression effective. Une évolution possible est IPFS avec chiffrement par diplômé et destruction de la clé pour l'effacement."),
    H2("2.3 Pile technique"),
    ...TABLE([
      ["Couche", "Technologie"],
      ["Contrat", "Solidity 0.8.28, OpenZeppelin 5 (Ownable2Step, Pausable, EIP712, ECDSA)"],
      ["Outillage", "Hardhat 2, Mocha/Chai, solidity-coverage, gas reporter"],
      ["dApp", "React 18, Vite, ethers.js v6, qrcode.react, html5-qrcode"],
      ["Off-chain", "Node.js, Express, stockage fichier"],
      ["Démonstration", "Réseau local Hardhat (chaîne 31337), Playwright avec Google Chrome"],
    ], [2200, 7400]),

    H1("3. Smart contract DiplomaRegistry"),
    H2("3.1 Modèle de données"),
    P("Les champs de la structure sont ordonnés pour occuper quatre emplacements de stockage de 32 octets, ce qui réduit le coût en gas."),
    ...CODE(between("enum Status", "struct Issuance")),
    P(""),
    P("Trois tables complètent la structure : **idOfHash** permet de vérifier un PDF sans connaître son identifiant et interdit le double ancrage ; **diplomaInstitution** mémorise l'institution au moment de l'émission, pour que la nouvelle clé puisse gérer les anciens diplômes après une rotation ; **revokedBy** mémorise l'auteur d'une révocation."),
    H2("3.2 Fonctions"),
    ...TABLE([
      ["Fonction", "Accès", "Rôle"],
      ["registerInstitution, addIssuer, removeIssuer", "Administrateur", "Gestion des institutions et des clés"],
      ["reportCompromised(issuer, since)", "Administrateur", "Clé volée : invalide les actions depuis la date du vol"],
      ["pause / unpause", "Administrateur", "Arrêt d'urgence des émissions"],
      ["issueDiploma, issueBatch", "Émetteur", "Ancrage d'un diplôme ou d'une promotion"],
      ["issueDiplomaBySig", "Tout relayeur", "Émission signée par l'institution, gas payé par un tiers"],
      ["revokeDiploma", "Institution ou administrateur", "Révocation motivée"],
      ["verify, statusOf, getDiploma, diplomasOf", "Public", "Lectures gratuites"],
    ], [3900, 2000, 3700]),
    H2("3.3 Émission : vérifications puis effets"),
    ...CODE(between("function _issue(", "/// @dev Réémission")),
    P(""),
    H2("3.4 Statut d'un diplôme"),
    P("Le statut n'est pas stocké : il est calculé à la lecture. Déclarer une clé compromise invalide ainsi un nombre quelconque de diplômes en une seule transaction à coût constant."),
    ...CODE(between("function statusOf(", "/// @dev Une révocation signée")),
    P(""),
    ...TABLE([
      ["Statut", "Condition", "Affichage"],
      ["Unknown", "Identifiant inexistant ou empreinte différente", "❌ Invalide"],
      ["Valid", "Enregistré, ni révoqué ni compromis", "✅ Valide"],
      ["Revoked", "Révocation par une clé de confiance", "⚠️ Révoqué (motif)"],
      ["Compromised", "Émis après la date de vol de la clé", "⚠️ Révoqué (clé compromise)"],
    ], [2000, 4900, 2700]),
    H2("3.5 Sémantique de la révocation"),
    LI("**Erreur de saisie** : le diplôme est annulé mais le même PDF peut être réémis (mauvaise adresse étudiant, par exemple)."),
    LI("**Fraude ou plagiat** : l'empreinte est bloquée définitivement ; toute nouvelle émission du même fichier est refusée."),
    P("La révocation n'efface rien : l'émission et la révocation restent visibles dans l'historique, avec leurs dates et leurs auteurs."),

    H1("4. Stockage off-chain et application"),
    H2("4.1 Serveur de documents"),
    P("Publier l'URI on-chain ne suffit pas à protéger les métadonnées : quiconque lit les événements la connaît. Le serveur exige donc pour chaque accès une signature du wallet sur un message horodaté (validité de 5 minutes), puis interroge le contrat pour vérifier les droits."),
    ...TABLE([
      ["Requête", "Autorisé à", "Contrôle"],
      ["POST /api/documents", "Émetteur", "Signature de l'empreinte, institutionOf ≠ 0, fichier PDF"],
      ["GET /api/documents/:id", "Institution ou étudiant titulaire", "Signature, lecture du diplôme on-chain"],
      ["DELETE /api/documents/:id", "Institution", "Signature, effacement définitif du fichier"],
    ], [2900, 2900, 3800]),
    H2("4.2 Parcours d'émission"),
    LI("L'institution choisit le PDF ; son empreinte SHA-256 est calculée dans le navigateur."),
    LI("Elle signe le dépôt ; le serveur enregistre le PDF et les métadonnées et renvoie une URI aléatoire."),
    LI("Elle signe la transaction issueDiploma(student, hash, uri)."),
    H2("4.3 Parcours de vérification"),
    P("Le vérificateur dépose le PDF reçu. L'empreinte est calculée localement, puis comparée au registre par des appels en lecture : le fichier ne quitte jamais son poste. Le QR code contient un lien avec le seul identifiant du diplôme."),
    P("Un QR code recopié sur un faux document afficherait un enregistrement réel. C'est pourquoi un scan seul n'affiche jamais « authentique » : il montre « enregistrement trouvé » et demande le PDF. Un diplôme révoqué, lui, est signalé immédiatement."),

    H1("5. Analyse de sécurité"),
    H2("5.1 Confidentialité et RGPD"),
    P("Aucun nom, intitulé, année ou mention n'est écrit on-chain, même haché : un hash de nom ou de mention se retrouverait facilement par dictionnaire. L'empreinte porte sur le PDF entier."),
    P("**Droit à l'effacement contre immuabilité.** Les transactions ne peuvent pas être supprimées. L'effacement porte sur les données off-chain (PDF et métadonnées) ; il reste on-chain une empreinte et une adresse. Ces éléments restent des données pseudonymes au sens du RGPD tant qu'un lien avec la personne existe ailleurs : un diplômé qui détient encore son PDF permet de refaire le lien. L'effacement réduit donc fortement le risque sans l'annuler. Pour l'atténuer : une adresse dédiée au diplôme, et l'information de l'étudiant avant l'émission."),
    H2("5.2 Intégrité"),
    P("SHA-256 est résistant à la préimage et aux collisions : modifier un seul octet du PDF change entièrement l'empreinte, et fabriquer un autre fichier de même empreinte est hors de portée. L'empreinte seule ne prouve pas l'origine ; c'est la transaction, signée par une clé autorisée par l'administrateur, qui la prouve. Limite : un PDF ré-enregistré ou scanné a une autre empreinte et sera déclaré invalide ; seul le fichier d'origine fait foi."),
    H2("5.3 Contrôle d'accès"),
    P("Les fonctions d'administration sont protégées par onlyOwner, le transfert de propriété se fait en deux temps (une erreur d'adresse ne fait pas perdre le contrat) et l'émission exige une institution active. Une institution ne peut pas révoquer les diplômes d'une autre. Le risque principal est l'émetteur compromis, traité en 5.5 ; l'administrateur unique est un point de centralisation, à confier en production à un portefeuille multi-signature."),
    H2("5.4 Patterns de sécurité"),
    LI("**Checks-effects-interactions** : toutes les conditions sont contrôlées avant toute écriture, et le contrat ne fait aucun appel externe."),
    LI("**Réentrance** : impossible en l'état, faute d'appel externe et de transfert d'ether ; aucune fonction n'est payable."),
    LI("**Validation des entrées** : adresse non nulle, empreinte non nulle, URI limitée à 200 octets, lot de 1 à 50, motif obligatoire, date de compromission non future."),
    LI("**Signatures** : EIP-712 (domaine lié au contrat et à la chaîne), nonce anti-rejeu, date limite, ECDSA d'OpenZeppelin."),
    LI("**Débordements** : contrôlés nativement par Solidity 0.8."),
    H2("5.5 Cycle de vie des clés"),
    P("Si la clé d'une institution est volée, la procédure est la suivante :"),
    P("1. Estimer la date du vol."),
    P("2. L'administrateur appelle reportCompromised(clé, date) : la clé est retirée et ne pourra jamais être réautorisée."),
    P("3. Tous les diplômes émis par cette clé depuis cette date deviennent invalides, et ses révocations depuis cette date sont ignorées."),
    P("4. L'administrateur autorise une nouvelle clé pour la même institution (addIssuer)."),
    P("5. L'institution réémet les diplômes légitimes émis pendant la période douteuse."),
    P("Un retrait ordinaire (départ d'un agent, renouvellement) utilise removeIssuer : les diplômes déjà émis restent valides. En production : portefeuille matériel ou multi-signature, et surveillance des événements Issued."),
    H2("5.6 Vulnérabilités identifiées pendant la revue et corrigées"),
    ...TABLE([
      ["Constat", "Impact", "Correctif et test"],
      ["Une clé volée pouvait révoquer tous les diplômes de l'institution, sans retour possible", "Déni de service sur des diplômes authentiques", "Mémorisation de revokedBy ; révocations postérieures au vol ignorées (test « annule les révocations faites avec la clé volée »)"],
      ["renounceOwnership hérité d'Ownable restait appelable", "Plus aucune rotation de clé possible", "Fonction redéfinie pour échouer (test « interdit de renoncer à l'administration »)"],
    ], [3200, 2400, 4000]),
    H2("5.7 Risques résiduels acceptés"),
    LI("L'administrateur est de confiance : il peut modifier une date de compromission, ce qui change le statut de diplômes."),
    LI("Un émetteur autorisé qui détiendrait le PDF d'un autre établissement pourrait l'ancrer le premier ; l'administrateur peut alors le révoquer pour erreur, ce qui libère l'empreinte."),
    LI("Le serveur de démonstration fonctionne en HTTP, sans chiffrement au repos ni limitation de débit ; une signature interceptée est rejouable pendant 5 minutes."),
    LI("Une signature EIP-712 non encore relayée ne peut être annulée avant sa date limite."),

    H1("6. Tests, couverture et coûts"),
    P("La suite compte **25 tests**, cas d'erreur compris : accès refusés, entrées invalides, doublons, lots, pause, PDF modifié, révocations, vol de clé, signatures rejouées, falsifiées ou expirées. La couverture est de **100 % des fonctions, instructions et lignes**, et de 96,5 % des branches, au-dessus du seuil de 80 %."),
    ...FIG("t02-tests.png", "Exécution de la suite de tests (npm test)", 470, 470),
    ...FIG("t03-couverture.png", "Couverture mesurée par solidity-coverage", 600),
    H2("6.1 Coût en gas"),
    ...TABLE([
      ["Opération", "Gas moyen (tests)"],
      ["Déploiement", "2 086 549"],
      ["issueDiploma", "266 795"],
      ["issueDiplomaBySig", "306 389"],
      ["revokeDiploma", "59 745"],
      ["reportCompromised", "50 302"],
      ["addIssuer", "52 398"],
      ["verify", "0 (lecture)"],
    ], [4800, 4800]),
    P("Le coût d'émission vient surtout du stockage de l'URI, de l'empreinte et des index. Optimisations appliquées : structure compactée, erreurs personnalisées, paramètres en calldata, optimiseur activé, statut calculé plutôt que stocké. Piste : n'émettre l'URI que dans l'événement, ou ancrer la racine de Merkle d'une promotion."),
    ...FIG("t04-gas.png", "Rapport de gas", 470, 420),

    H1("7. Déploiement et exécution"),
    P("La démonstration utilise le réseau local Hardhat, autorisé par le cahier des charges. La configuration Sepolia est prête (variables SEPOLIA_RPC_URL et DEPLOYER_PRIVATE_KEY) ; **le déploiement sur testnet n'a pas été effectué**."),
    ...CODE("npm install\nnpm --prefix web install\nnpm run node            # terminal 1 : blockchain locale\nnpm run deploy:local    # terminal 2 : déploiement\nnpm run server          # terminal 3 : stockage off-chain\nnpm run web             # terminal 4 : http://localhost:5173\nnpm run demo            # ou : scénario complet automatique (services arrêtés)"),
    P(""),
    ...FIG("t01-compilation.png", "Compilation", 560),
    ...FIG("t05-noeud.png", "Démarrage du nœud Hardhat (comptes publics de test)", 470, 380),
    ...FIG("t06-deploiement.png", "Déploiement du contrat", 560),

    H1("8. Démonstration"),
    P("Les captures suivantes proviennent du scénario automatisé (scripts/demo.js) exécuté dans Google Chrome. Les diplômes et les personnes sont fictifs. Les images de terminal reproduisent la sortie réelle des commandes."),
    H2("8.1 Administration et émission"),
    ...FIG("01-accueil-verification.png", "Page publique de vérification"),
    ...FIG("02-administration.png", "Gestion des émetteurs par l'administrateur"),
    ...FIG("03-emission-formulaire.png", "Formulaire d'émission avec empreinte calculée dans le navigateur"),
    ...FIG("04-emission-reussie.png", "Diplôme émis, transaction confirmée"),
    ...FIG("05-erreur-double-emission.png", "Refus d'un second ancrage du même PDF"),
    H2("8.2 Étudiant et vérification"),
    ...FIG("06-espace-etudiant-qr.png", "Espace étudiant et QR code"),
    ...FIG("07-verification-valide.png", "PDF authentique"),
    ...FIG("08-verification-falsifie.png", "PDF falsifié (mention modifiée)"),
    ...FIG("09-verification-qr.png", "Lecture d'une image de QR code"),
    ...FIG("10-qr-puis-pdf.png", "QR code puis PDF : authenticité confirmée"),
    H2("8.3 Révocation et sécurité"),
    ...FIG("11-revocation.png", "Révocation pour fraude"),
    ...FIG("12-verification-revoque.png", "Vérification d'un diplôme révoqué"),
    ...FIG("13-acces-refuse.png", "Compte non autorisé sur l'espace institution"),
    ...FIG("14-rotation-cle.png", "Clé compromise puis nouvelle clé autorisée"),
    ...FIG("15-verification-cle-compromise.png", "Diplôme émis après la date de vol"),
    ...FIG("16-historique.png", "Historique construit à partir des événements"),
    ...FIG("17-mobile.png", "Affichage mobile", 250, 500),
    H2("8.4 Traces techniques"),
    ...FIG("t07-serveur-acces-refuse.png", "Lecture off-chain sans signature : refusée", 560),
    ...FIG("t08-transactions-noeud.png", "Transactions enregistrées par le nœud", 500, 560),

    H1("9. Organisation et répartition du travail"),
    P("Répartition proposée, à ajuster selon le travail réel de chaque membre :"),
    ...TABLE([
      ["Membre", "Responsabilité principale"],
      [MEMBERS[0], "Smart contract, tests, revue de sécurité"],
      [MEMBERS[1], "dApp : institution et administration"],
      [MEMBERS[2], "dApp : étudiant, vérification, QR code"],
      [MEMBERS[3], "Serveur off-chain, déploiement, rapport"],
    ], [3600, 6000]),
    H1("10. Limites et perspectives"),
    LI("Déployer sur Sepolia et vérifier le code source sur Etherscan."),
    LI("Confier l'administration à un multi-signature avec délai sur les actions sensibles."),
    LI("Ajouter à la dApp l'émission par lot et la signature EIP-712 relayée, déjà présentes dans le contrat."),
    LI("Ancrer une racine de Merkle par promotion pour réduire le coût par diplôme."),
    LI("Adopter les Verifiable Credentials du W3C et la divulgation sélective."),
    LI("Remplacer le stockage fichier par une base chiffrée, servie en HTTPS avec limitation de débit."),
    H1("11. Conclusion"),
    P("DiplomaChain couvre les fonctions F1 à F9 : émission, révocation, vérification publique, QR code et historique. L'architecture hybride garde les données personnelles hors chaîne, et la procédure de compromission de clé permet de réagir à un vol sans réécrire le registre. Les tests automatisés et le scénario reproductible permettent de rejouer la démonstration à l'identique."),
  ];
  await save("Rapport_DiplomaChain.docx", c, "DiplomaChain — Rapport technique");
}

/* ------------------------------------------------------------ Dossier de conception J1 */
async function design() {
  figure = 0;
  await save("Dossier_conception_J1.docx", [
    centered("DiplomaChain — Dossier de conception (J1)", 34, { bold: true }),
    centered(MEMBERS.join(" · "), 20),
    H1("1. Besoin"),
    P("Permettre à une école d'émettre et de révoquer des diplômes, à l'étudiant de les partager, et à tout tiers de les vérifier sans compte, sans exposer de données personnelles sur la blockchain."),
    H1("2. Architecture"),
    ...FIG("architecture.png", "Architecture retenue", 560),
    H1("3. Choix on-chain / off-chain"),
    ...TABLE(ON_OFF, [3200, 1400, 5000]),
    H1("4. Contrat"),
    LI("Ownable2Step pour l'administrateur ; liste d'émetteurs rattachés à une institution."),
    LI("issueDiploma, issueBatch (≤ 50), revokeDiploma avec motif, verify, événements."),
    LI("Procédure de clé compromise et arrêt d'urgence."),
    H1("5. Écrans"),
    ...TABLE([
      ["Écran", "Contenu"],
      ["Vérifier (public)", "PDF, identifiant, image de QR ou caméra → bandeau de résultat"],
      ["Institution", "Formulaire d'émission ; tableau des diplômes avec révocation et effacement"],
      ["Étudiant", "Cartes des diplômes, QR code, téléchargement"],
      ["Historique", "Tableau des événements"],
      ["Administration", "Institutions, émetteurs, clé volée"],
    ], [2600, 7000]),
    H1("6. Planning"),
    ...TABLE([
      ["Semaine", "Livrable"],
      ["S1", "Ce dossier"], ["S2", "Contrat et tests de base"], ["S3", "Sécurisation, couverture ≥ 80 %"],
      ["S4", "Interfaces institution et étudiant"], ["S5", "Vérification publique, QR, déploiement"], ["S6", "Rapport, vidéo, soutenance"],
    ], [2000, 7600]),
  ], "Dossier de conception");
}

/* ------------------------------------------------------------ Présentation (15 min) */
async function slides() {
  const p = new Pptx();
  p.layout = "LAYOUT_WIDE";
  const base = (title, notes) => {
    const s = p.addSlide();
    s.background = { color: "FFFFFF" };
    s.addShape("rect", { x: 0, y: 0, w: 13.33, h: 1.05, fill: { color: "0F1E3D" } });
    s.addText(title, { x: 0.5, y: 0.15, w: 12.3, h: 0.75, fontSize: 28, bold: true, color: "FFFFFF" });
    s.addNotes(notes);
    return s;
  };
  const bullets = (title, items, notes) =>
    base(title, notes).addText(items.map((t) => ({ text: t, options: { bullet: true, breakLine: true } })), { x: 0.7, y: 1.4, w: 12, h: 5.6, fontSize: 24, color: "16233A", valign: "top", paraSpaceAfter: 16 });
  const picture = (title, file, notes) => {
    const { w, h } = size(shot(file));
    const scale = Math.min(12.3 / w, 6 / h);
    base(title, notes).addImage({ path: shot(file), x: (13.33 - w * scale) / 2, y: 1.25, w: w * scale, h: h * scale });
  };

  const first = p.addSlide();
  first.background = { color: "0F1E3D" };
  first.addText("DiplomaChain", { x: 0.8, y: 1.6, w: 11.7, h: 1.2, fontSize: 54, bold: true, color: "FFFFFF" });
  first.addText("Émission et vérification de diplômes sur blockchain", { x: 0.8, y: 2.9, w: 11.7, h: 0.7, fontSize: 26, color: "C7D2FE" });
  first.addText(`${MEMBERS.join(" · ")}\nEncadrant : Pr. Said Hraoui — ENSA de Fès`, { x: 0.8, y: 5, w: 11.7, h: 1.2, fontSize: 18, color: "FFFFFF" });
  first.addNotes("Présenter l'équipe et annoncer le plan. (30 s)");

  bullets("Problème et objectif", ["La fraude aux diplômes pénalise écoles, employeurs et diplômés", "La vérification actuelle est lente et manuelle", "Objectif : vérifier en quelques secondes, sans contacter l'école", "Contrainte : aucune donnée personnelle en clair on-chain"], "1 min.");
  bullets("Acteurs", ["Administrateur : autorise les clés émettrices", "Institution : émet et révoque", "Étudiant : consulte et partage par QR code", "Vérificateur : contrôle sans compte ni wallet"], "1 min.");
  picture("Architecture hybride", "architecture.png", "Suivre les flèches : hachage local, stockage off-chain, ancrage, lecture. (1 min 30)");
  bullets("On-chain ou off-chain ?", ["On-chain : SHA-256, adresses, dates, statut, URI aléatoire", "Off-chain : PDF, nom, intitulé, année, mention", "Accès off-chain par signature du wallet", "Effacement possible ; l'empreinte reste (pseudonyme)"], "Expliquer la tension RGPD / immuabilité. (1 min 30)");
  bullets("Le contrat DiplomaRegistry", ["issueDiploma, issueBatch (≤ 50), issueDiplomaBySig", "revokeDiploma : erreur, fraude, plagiat", "verify : validité, émetteur, date, statut", "Ownable2Step, Pausable, EIP-712 (OpenZeppelin)", "Structure compactée sur 4 slots"], "1 min 30.");
  picture("Émission", "04-emission-reussie.png", "Démo en direct si possible. (1 min)");
  picture("Étudiant : QR code", "06-espace-etudiant-qr.png", "30 s.");
  picture("Vérification : authentique", "07-verification-valide.png", "30 s.");
  picture("Vérification : falsifié", "08-verification-falsifie.png", "Seule la mention a changé. (30 s)");
  picture("Vérification : révoqué", "12-verification-revoque.png", "30 s.");
  bullets("Si la clé de l'école est volée", ["reportCompromised(clé, date du vol)", "Émissions postérieures : invalides", "Révocations postérieures : ignorées", "Nouvelle clé pour la même institution, puis réémission"], "1 min 30.");
  bullets("Sécurité", ["Contrôle d'accès sur chaque écriture", "Aucun appel externe : pas de réentrance", "Entrées validées, signatures avec nonce et échéance", "2 failles trouvées en revue, corrigées et testées", "Limite : administrateur unique → multisig"], "1 min 30.");
  picture("25 tests — 100 % des fonctions", "t03-couverture.png", "45 s.");
  bullets("Limites et conclusion", ["Démonstration en réseau local ; Sepolia à faire", "Lot et méta-transactions non exposés dans la dApp", "Perspectives : Merkle, multisig, Verifiable Credentials", "F1 à F9 réalisées"], "Conclure et ouvrir aux questions. (45 s)");
  await p.writeFile({ fileName: path.join(DOCS, "Soutenance_DiplomaChain.pptx") });
  console.log("écrit Soutenance_DiplomaChain.pptx");
}

(async () => {
  await diagram();
  await report();
  await design();
  await slides();
})();
