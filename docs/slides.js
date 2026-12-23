// Présentation de soutenance :  node docs/slides.js
const fs = require("fs");
const path = require("path");
const Pptx = require("pptxgenjs");
const React = require("react");
const ReactDOMServer = require("react-dom/server");
const sharp = require("sharp");
const JSZip = require("jszip");
const fa = require("react-icons/fa6");

const OUT = path.join(__dirname, "Soutenance_DiplomaChain.pptx");
const shot = (name) => path.join(__dirname, "captures", name);

const HEX = {
  ink: "0B1630", white: "FFFFFF", navy: "152750", mist: "F3F5FA",
  gold: "D4A62A", green: "17855A", red: "C0392B", amber: "C77700", grey: "5B6780",
};
const HEAD = "Cambria";
const BODY = "Calibri";

async function icon(name, color) {
  const svg = ReactDOMServer.renderToStaticMarkup(React.createElement(fa[name], { color: `#${color}`, size: "256" }));
  return `image/png;base64,${(await sharp(Buffer.from(svg)).png().toBuffer()).toString("base64")}`;
}

const pptx = new Pptx();
pptx.layout = "LAYOUT_WIDE";
pptx.theme = { headFontFace: HEAD, bodyFontFace: BODY };
pptx.title = "DiplomaChain — Soutenance";
const C = pptx.SchemeColor;
// Rôles du thème : modifiables d'un coup dans PowerPoint (Création > Variantes).
const INK = C.text1, WHITE = C.background1, NAVY = C.text2, MIST = C.background2;
const GOLD = C.accent1, GREEN = C.accent2, RED = C.accent3, AMBER = C.accent4, GREY = C.accent5;

const title = (color) => ({
  placeholder: {
    options: { name: "title", type: "title", x: 0.7, y: 0.4, w: 11.9, h: 0.8, fontSize: 36, bold: true, color, align: "left", valign: "middle", margin: 0 },
    text: "",
  },
});
pptx.defineSlideMaster({ title: "CLAIR", background: { color: HEX.white }, objects: [title(INK)], slideNumber: { x: 12.4, y: 7.0, w: 0.6, h: 0.3, fontSize: 11, color: GREY } });
pptx.defineSlideMaster({ title: "SOMBRE", background: { color: HEX.ink }, objects: [title(WHITE)] });
pptx.defineSlideMaster({ title: "COUVERTURE", background: { color: HEX.ink }, objects: [] });

let section = "";
const open = (name) => { section = name; pptx.addSection({ title: name }); };
function slide(heading, notes, master = "CLAIR") {
  const s = pptx.addSlide({ masterName: master, sectionTitle: section });
  if (heading) s.addText(heading, { placeholder: "title" });
  s.addNotes(notes);
  return s;
}

const text = (s, value, x, y, w, h, o = {}) =>
  s.addText(value, { x, y, w, h, isTextBox: true, margin: 0, fontSize: 16, color: INK, valign: "top", ...o });
const box = (s, x, y, w, h, fill = MIST, o = {}) =>
  s.addShape(pptx.ShapeType.roundRect, { x, y, w, h, fill: { color: fill }, line: { type: "none" }, rectRadius: 0.12, ...o });
async function badge(s, name, x, y, size = 0.8, fill = NAVY, color = HEX.gold) {
  s.addShape(pptx.ShapeType.ellipse, { x, y, w: size, h: size, fill: { color: fill }, line: { type: "none" } });
  const pad = size * 0.26;
  s.addImage({ data: await icon(name, color), x: x + pad, y: y + pad, w: size - 2 * pad, h: size - 2 * pad, altText: name });
}
const arrow = (s, x, y, w, h, o = {}) =>
  s.addShape(pptx.ShapeType.line, { x, y, w, h, line: { color: GOLD, width: 2.5, endArrowType: "triangle" }, ...o });

/** Motif : une chaîne de blocs reliés. */
function chain(s, x, y, count, size = 0.34) {
  for (let i = 0; i < count; i++) {
    const bx = x + i * (size + 0.3);
    s.addShape(pptx.ShapeType.roundRect, { x: bx, y, w: size, h: size, rectRadius: 0.06, fill: { color: i === count - 1 ? GOLD : NAVY }, line: { color: GOLD, width: 1.25 } });
    if (i < count - 1) s.addShape(pptx.ShapeType.line, { x: bx + size, y: y + size / 2, w: 0.3, h: 0, line: { color: GOLD, width: 1.25 } });
  }
}

/** Capture placée dans un cadre, sans déformation. */
function picture(s, file, x, y, w, h, altText) {
  const b = fs.readFileSync(shot(file));
  const ratio = b.readUInt32BE(16) / b.readUInt32BE(20);
  const width = Math.min(w, h * ratio), height = width / ratio;
  s.addImage({ path: shot(file), x: x + (w - width) / 2, y, w: width, h: height, altText, shadow: { type: "outer", color: HEX.ink, opacity: 0.22, blur: 14, offset: 5, angle: 90 } });
}

async function build() {
  const MEMBERS = ["GUISSI Mohammed", "[Nom du membre 2]", "[Nom du membre 3]", "[Nom du membre 4]"];

  open("Introduction");
  {
    const s = slide(null, "Présenter l'équipe et le plan : problème, solution, démonstration, sécurité. (30 s)", "COUVERTURE");
    chain(s, 0.8, 0.8, 5);
    text(s, "DiplomaChain", 0.8, 1.9, 9, 1.2, { fontSize: 66, bold: true, color: WHITE, fontFace: HEAD });
    text(s, "Des diplômes que n'importe qui peut vérifier en quelques secondes", 0.8, 3.25, 7.6, 1, { fontSize: 24, color: GOLD });
    text(s, MEMBERS.join("  ·  "), 0.8, 5.6, 11.8, 0.4, { fontSize: 18, color: WHITE });
    text(s, "Encadrant : Pr. Said Hraoui  —  ENSA de Fès  —  Technologie Blockchain", 0.8, 6.15, 11.8, 0.4, { fontSize: 14, color: MIST });
    s.addShape(pptx.ShapeType.ellipse, { x: 9.3, y: 1.3, w: 3.2, h: 3.2, fill: { color: NAVY }, line: { color: GOLD, width: 3 } });
    s.addShape(pptx.ShapeType.ellipse, { x: 9.55, y: 1.55, w: 2.7, h: 2.7, fill: { type: "none" }, line: { color: GOLD, width: 1, dashType: "dash" } });
    s.addImage({ data: await icon("FaGraduationCap", HEX.gold), x: 10.05, y: 2.05, w: 1.7, h: 1.7, altText: "Diplôme" });
  }
  {
    const s = slide("Un faux diplôme est difficile à détecter", "La vérification dépend aujourd'hui de l'école. (1 min)");
    const cards = [
      ["FaFileCircleXmark", "Falsification facile", "Un PDF ou un scan se modifie en quelques minutes."],
      ["FaHourglassHalf", "Vérification lente", "Courrier ou e-mail à l'établissement, puis attente."],
      ["FaUserShield", "Données exposées", "Un registre public ne doit publier aucun nom ni mention."],
    ];
    for (const [i, [ic, head, body]] of cards.entries()) {
      const x = 0.7 + i * 4.07;
      box(s, x, 1.7, 3.77, 3.2);
      await badge(s, ic, x + 0.35, 2.05, 0.95);
      text(s, head, x + 0.35, 3.3, 3.1, 0.5, { fontSize: 22, bold: true, fontFace: HEAD });
      text(s, body, x + 0.35, 3.9, 3.1, 0.8, { color: GREY });
    }
    box(s, 0.7, 5.35, 11.9, 1.25, NAVY);
    await badge(s, "FaBullseye", 1.05, 5.6, 0.75, GOLD, HEX.ink);
    text(s, "Objectif : prouver l'authenticité sans contacter l'école et sans publier de données personnelles", 2.1, 5.6, 10.1, 0.75, { fontSize: 20, color: WHITE, valign: "middle" });
  }
  {
    const s = slide("Quatre acteurs, quatre droits différents", "Insister : le vérificateur n'a ni compte ni wallet. (1 min)");
    const actors = [
      ["FaUserGear", "Administrateur", "Autorise et retire les clés des institutions. Réagit à un vol de clé."],
      ["FaBuildingColumns", "Institution", "Émet les diplômes, les révoque avec un motif, efface les données."],
      ["FaUserGraduate", "Étudiant", "Retrouve ses diplômes et les partage par QR code."],
      ["FaMagnifyingGlass", "Vérificateur", "Dépose le PDF reçu. Gratuit, sans compte ni wallet."],
    ];
    for (const [i, [ic, head, body]] of actors.entries()) {
      const x = 0.7 + (i % 2) * 6.1, y = 1.65 + Math.floor(i / 2) * 2.55;
      box(s, x, y, 5.8, 2.25);
      await badge(s, ic, x + 0.35, y + 0.62, 1);
      text(s, head, x + 1.65, y + 0.45, 3.8, 0.5, { fontSize: 22, bold: true, fontFace: HEAD });
      text(s, body, x + 1.65, y + 1.05, 3.8, 0.9, { color: GREY });
    }
  }

  open("Solution");
  {
    const s = slide("Le document reste privé, la preuve est publique", "Suivre : hachage local, ancrage, stockage hors chaîne, vérification. (1 min 30)");
    const node = async (x, y, ic, head, body, dark) => {
      box(s, x, y, 3.3, 1.55, dark ? NAVY : MIST);
      await badge(s, ic, x + 0.22, y + 0.42, 0.7, dark ? GOLD : NAVY, dark ? HEX.ink : HEX.gold);
      text(s, head, x + 1.1, y + 0.3, 2.05, 0.4, { fontSize: 17, bold: true, color: dark ? WHITE : INK });
      text(s, body, x + 1.1, y + 0.75, 2.05, 0.65, { fontSize: 14, color: dark ? MIST : GREY });
    };
    await node(0.7, 1.75, "FaFilePdf", "PDF du diplôme", "sur le poste de l'utilisateur");
    await node(5.0, 1.75, "FaFingerprint", "SHA-256", "calculé dans le navigateur");
    await node(9.3, 1.75, "FaCubes", "DiplomaRegistry", "empreinte, émetteur, date, statut", true);
    arrow(s, 4.1, 2.52, 0.8, 0);
    arrow(s, 8.4, 2.52, 0.8, 0);
    await node(0.7, 4.6, "FaServer", "Serveur privé", "PDF, nom, mention : accès signé");
    await node(9.3, 4.6, "FaGlobe", "Page publique", "lecture gratuite du registre");
    arrow(s, 2.35, 3.4, 0, 1.1);
    arrow(s, 10.95, 3.4, 0, 1.1, { flipV: true });
    text(s, "dépôt signé", 2.55, 3.8, 1.6, 0.3, { fontSize: 14, color: GREY });
    text(s, "vérification", 11.15, 3.8, 1.5, 0.3, { fontSize: 14, color: GREY });
    text(s, "La blockchain ne prouve que trois choses : qui a émis, quand, et que rien n'a changé.", 4.3, 4.85, 4.7, 1.1, { fontSize: 20, italic: true, align: "center", fontFace: HEAD, color: NAVY });
    chain(s, 5.3, 6.3, 5, 0.3);
  }
  {
    const s = slide("On-chain ou off-chain ?", "Expliquer la tension entre droit à l'effacement et immuabilité. (1 min 30)");
    const column = async (x, ic, head, items, fill, ink, sub) => {
      box(s, x, 1.6, 5.8, 4.45, fill);
      await badge(s, ic, x + 0.4, 1.9, 0.85, sub ? GOLD : NAVY, sub ? HEX.ink : HEX.gold);
      text(s, head, x + 1.45, 2.05, 4, 0.55, { fontSize: 24, bold: true, color: ink, fontFace: HEAD, valign: "middle" });
      for (const [i, item] of items.entries()) {
        s.addImage({ data: await icon("FaCheck", HEX.gold), x: x + 0.45, y: 3.17 + i * 0.68, w: 0.25, h: 0.25, altText: "" });
        text(s, item, x + 0.9, 3.12 + i * 0.68, 4.6, 0.4, { fontSize: 18, color: ink });
      }
    };
    await column(0.7, "FaCubes", "Sur la chaîne", ["Empreinte SHA-256 du PDF", "Adresses étudiant et institution", "Dates, statut, motif de révocation", "URI aléatoire, sans information"], NAVY, WHITE, true);
    await column(6.8, "FaServer", "Hors chaîne", ["Fichier PDF", "Nom du diplômé", "Intitulé et année", "Mention"], MIST, INK, false);
    text(s, "Effacement : les données nominatives sont supprimées du serveur. L'empreinte reste, mais elle est seulement pseudonyme.", 0.7, 6.35, 11.6, 0.5, { fontSize: 16, color: GREY, align: "center" });
  }
  {
    const s = slide("Le contrat DiplomaRegistry", "Solidity 0.8.28 et OpenZeppelin 5. Détailler une fonction par membre si besoin. (1 min 30)");
    const fns = [
      ["FaStamp", "issueDiploma", "Ancre une empreinte. Variantes : lot de 50 maximum, ou signature EIP-712."],
      ["FaBan", "revokeDiploma", "Motif obligatoire : erreur, fraude ou plagiat."],
      ["FaCircleCheck", "verify", "Retourne validité, émetteur, date et statut. Lecture gratuite."],
      ["FaKey", "addIssuer / removeIssuer", "L'administrateur gère les clés de chaque institution."],
      ["FaTriangleExclamation", "reportCompromised", "Neutralise tout ce qu'a fait une clé volée après la date du vol."],
      ["FaCirclePause", "pause", "Arrêt d'urgence des émissions, sans bloquer les vérifications."],
    ];
    for (const [i, [ic, head, body]] of fns.entries()) {
      const x = 0.7 + (i % 2) * 6.1, y = 1.6 + Math.floor(i / 2) * 1.75;
      box(s, x, y, 5.8, 1.55);
      await badge(s, ic, x + 0.28, y + 0.4, 0.75);
      text(s, head, x + 1.25, y + 0.22, 4.3, 0.4, { fontSize: 19, bold: true, fontFace: "Courier New" });
      text(s, body, x + 1.25, y + 0.7, 4.3, 0.7, { fontSize: 15, color: GREY });
    }
  }

  open("Démonstration");
  const demo = async (heading, file, steps, notes) => {
    const s = slide(heading, notes);
    picture(s, file, 4.75, 1.55, 7.9, 5.3, heading);
    for (const [i, [head, body]] of steps.entries()) {
      const y = 1.7 + i * 1.55;
      s.addText(String(i + 1), { shape: pptx.ShapeType.ellipse, x: 0.7, y, w: 0.6, h: 0.6, fill: { color: NAVY }, color: GOLD, fontSize: 18, bold: true, align: "center", valign: "middle", margin: 0 });
      text(s, head, 1.5, y + 0.02, 2.9, 0.4, { fontSize: 18, bold: true });
      text(s, body, 1.5, y + 0.48, 2.9, 0.85, { fontSize: 14, color: GREY });
    }
  };
  await demo("Émettre un diplôme", "04-emission-reussie.png", [
    ["Choisir le PDF", "Son empreinte est calculée localement."],
    ["Signer le dépôt", "PDF et métadonnées vont sur le serveur privé."],
    ["Signer la transaction", "L'empreinte est ancrée et l'événement Issued émis."],
  ], "Démonstration en direct si possible. (1 min)");
  await demo("Partager par QR code", "06-espace-etudiant-qr.png", [
    ["Se connecter", "L'étudiant voit uniquement ses diplômes."],
    ["Partager le QR", "Il contient seulement l'identifiant."],
    ["Joindre le PDF", "Le QR seul n'affiche jamais « authentique »."],
  ], "Expliquer pourquoi le QR seul ne suffit pas. (45 s)");
  {
    const s = slide("Trois réponses possibles", "Seul un PDF identique à l'octet près est déclaré authentique. (30 s)");
    const verdicts = [
      ["FaCircleCheck", "Valide", "Le PDF est identique à celui ancré et le diplôme n'est pas révoqué.", GREEN],
      ["FaCircleXmark", "Invalide", "Aucune empreinte ne correspond : un seul octet modifié suffit.", RED],
      ["FaTriangleExclamation", "Révoqué", "Enregistré puis annulé, ou émis avec une clé volée.", AMBER],
    ];
    for (const [i, [ic, head, body, color]] of verdicts.entries()) {
      const x = 0.7 + i * 4.07;
      box(s, x, 1.75, 3.77, 4.6, color);
      await badge(s, ic, x + 1.34, 2.25, 1.1, WHITE, [HEX.green, HEX.red, HEX.amber][i]);
      text(s, head, x + 0.3, 3.65, 3.17, 0.7, { fontSize: 34, bold: true, color: WHITE, align: "center", fontFace: HEAD });
      text(s, body, x + 0.4, 4.55, 2.97, 1.4, { fontSize: 18, color: WHITE, align: "center" });
    }
  }
  {
    const s = slide("Original contre falsifié", "Entre les deux fichiers, seule la mention a changé. (45 s)");
    picture(s, "07-verification-valide.png", 0.7, 1.55, 5.8, 4.6, "PDF authentique");
    picture(s, "08-verification-falsifie.png", 6.8, 1.55, 5.8, 4.6, "PDF falsifié");
    text(s, "Mention « Bien » : authentique", 0.7, 5.75, 5.8, 0.4, { fontSize: 18, bold: true, color: GREEN, align: "center" });
    text(s, "Mention « Très bien » : invalide", 6.8, 5.75, 5.8, 0.4, { fontSize: 18, bold: true, color: RED, align: "center" });
  }

  open("Sécurité");
  {
    const s = slide("Que se passe-t-il si la clé de l'école est volée ?", "La date du vol sépare ce qui reste valable de ce qui est neutralisé. (1 min 30)", "SOMBRE");
    s.addShape(pptx.ShapeType.line, { x: 0.9, y: 2.75, w: 11.5, h: 0, line: { color: GOLD, width: 3, endArrowType: "triangle" } });
    const steps = [
      ["FaCheck", "Avant le vol", "Les diplômes et les révocations restent valables."],
      ["FaKey", "Date du vol", "L'administrateur appelle reportCompromised."],
      ["FaBan", "Après le vol", "Émissions invalides et révocations ignorées."],
      ["FaRotate", "Rotation", "Nouvelle clé pour l'institution, puis réémission."],
    ];
    for (const [i, [ic, head, body]] of steps.entries()) {
      const x = 0.7 + i * 3.05;
      await badge(s, ic, x + 0.95, 2.3, 0.9, i === 1 ? RED : GOLD, i === 1 ? HEX.white : HEX.ink);
      text(s, head, x, 3.55, 2.8, 0.45, { fontSize: 22, bold: true, color: WHITE, align: "center", fontFace: HEAD });
      text(s, body, x + 0.15, 4.15, 2.5, 1.1, { fontSize: 16, color: MIST, align: "center" });
    }
    text(s, "Une seule transaction, quel que soit le nombre de diplômes : le statut est calculé à la lecture.", 0.7, 6.1, 11.9, 0.5, { fontSize: 18, italic: true, color: GOLD, align: "center" });
  }
  {
    const s = slide("Sécurité du contrat", "Citer les deux failles trouvées en revue : la grille le valorise. (1 min 30)");
    const rows = [
      ["FaLock", "Contrôle d'accès", "onlyOwner, Ownable2Step, émetteur actif exigé"],
      ["FaRotateRight", "Réentrance", "Aucun appel externe, aucun transfert d'ether"],
      ["FaListCheck", "Entrées validées", "Adresse, empreinte, taille d'URI et de lot"],
      ["FaSignature", "Signatures", "EIP-712, nonce anti-rejeu, date limite"],
    ];
    for (const [i, [ic, head, body]] of rows.entries()) {
      const y = 1.65 + i * 1.25;
      await badge(s, ic, 0.7, y, 0.85);
      text(s, head, 1.8, y + 0.05, 4.9, 0.4, { fontSize: 20, bold: true });
      text(s, body, 1.8, y + 0.48, 4.9, 0.4, { fontSize: 15, color: GREY });
    }
    box(s, 7.2, 1.65, 5.4, 4.95, NAVY);
    text(s, "2 failles trouvées et corrigées", 7.6, 2.0, 4.6, 0.9, { fontSize: 24, bold: true, color: GOLD, fontFace: HEAD });
    text(s, "Une clé volée pouvait révoquer des diplômes sans retour", 7.6, 3.15, 4.6, 0.7, { fontSize: 18, bold: true, color: WHITE });
    text(s, "Les révocations postérieures au vol sont désormais ignorées.", 7.6, 3.9, 4.6, 0.7, { fontSize: 15, color: MIST });
    text(s, "renounceOwnership pouvait bloquer l'administration", 7.6, 4.85, 4.6, 0.7, { fontSize: 18, bold: true, color: WHITE });
    text(s, "La fonction échoue maintenant. Les deux correctifs sont testés.", 7.6, 5.6, 4.6, 0.7, { fontSize: 15, color: MIST });
  }
  {
    const s = slide("Des tests au-dessus du seuil demandé", "Seuil exigé : 80 % des fonctions. (45 s)");
    const stats = [["25", "tests, cas d'erreur compris"], ["100 %", "des fonctions et des lignes"], ["96,5 %", "des branches"]];
    for (const [i, [value, label]] of stats.entries()) {
      const y = 1.6 + i * 1.7;
      box(s, 0.7, y, 4.2, 1.5);
      text(s, value, 0.9, y + 0.12, 3.8, 0.8, { fontSize: 48, bold: true, align: "center", color: NAVY, fontFace: HEAD });
      text(s, label, 0.9, y + 0.98, 3.8, 0.35, { fontSize: 15, color: GREY, align: "center" });
    }
    text(s, "Coût moyen en gas", 5.5, 1.65, 7, 0.4, { fontSize: 20, bold: true });
    s.addChart(pptx.ChartType.bar, [{ name: "Gas", labels: ["issueDiplomaBySig", "issueDiploma", "revokeDiploma", "addIssuer", "reportCompromised"], values: [306389, 266795, 59745, 52398, 50302] }], {
      x: 5.4, y: 2.15, w: 7.2, h: 4.5, barDir: "bar", catAxisOrientation: "maxMin",
      chartColors: [HEX.navy], showValue: true, dataLabelPosition: "outEnd", dataLabelFormatCode: "#,##0", dataLabelFontSize: 13,
      catAxisLabelFontSize: 13, valAxisHidden: true, valGridLine: { style: "none" }, catGridLine: { style: "none" }, showLegend: false, barGapWidthPct: 45,
    });
  }

  open("Conclusion");
  {
    const s = slide("Limites et suite", "Être direct sur ce qui n'est pas fait. (45 s)");
    const cols = [
      ["FaCircleCheck", "Fait", GREEN, HEX.green, ["Fonctions F1 à F9", "Démonstration reproductible", "Signature EIP-712 au niveau contrat"]],
      ["FaHourglassHalf", "Pas encore", AMBER, HEX.amber, ["Déploiement sur Sepolia", "Lot et signature dans la dApp", "HTTPS et chiffrement du serveur"]],
      ["FaArrowTrendUp", "Perspectives", NAVY, HEX.navy, ["Racine de Merkle par promotion", "Administrateur multi-signature", "Verifiable Credentials (W3C)"]],
    ];
    for (const [i, [ic, head, color, hex, items]] of cols.entries()) {
      const x = 0.7 + i * 4.07;
      box(s, x, 1.7, 3.77, 4.8);
      await badge(s, ic, x + 0.35, 2.05, 0.9, color, HEX.white);
      text(s, head, x + 0.35, 3.2, 3.1, 0.5, { fontSize: 24, bold: true, fontFace: HEAD });
      items.forEach((item, k) => text(s, item, x + 0.35, 3.95 + k * 0.8, 3.1, 0.65, { fontSize: 17, color: GREY }));
    }
  }
  {
    const s = slide(null, "Ouvrir les questions. Chaque membre doit pouvoir répondre sur tout. ", "COUVERTURE");
    chain(s, 5.19, 1.3, 5);
    text(s, "Merci", 0.7, 2.4, 11.9, 1.3, { fontSize: 72, bold: true, color: WHITE, align: "center", fontFace: HEAD });
    text(s, "Vos questions ?", 0.7, 3.9, 11.9, 0.6, { fontSize: 28, color: GOLD, align: "center" });
    text(s, "github.com/guissii/diplomachain", 0.7, 5.6, 11.9, 0.4, { fontSize: 16, color: MIST, align: "center", fontFace: "Courier New" });
  }

  await pptx.writeFile({ fileName: OUT });
  await applyTheme();
  console.log("écrit", path.basename(OUT));
}

/** pptxgenjs ne sait pas écrire les couleurs du thème : on les inscrit après coup. */
async function applyTheme() {
  const zip = await JSZip.loadAsync(fs.readFileSync(OUT));
  const colors = { dk1: HEX.ink, lt1: HEX.white, dk2: HEX.navy, lt2: HEX.mist, accent1: HEX.gold, accent2: HEX.green, accent3: HEX.red, accent4: HEX.amber, accent5: HEX.grey, accent6: HEX.navy };
  for (const file of Object.keys(zip.files).filter((f) => /^ppt\/theme\/theme\d+\.xml$/.test(f))) {
    let xml = await zip.file(file).async("string");
    for (const [name, hex] of Object.entries(colors)) {
      xml = xml.replace(new RegExp(`<a:${name}>.*?</a:${name}>`, "s"), `<a:${name}><a:srgbClr val="${hex}"/></a:${name}>`);
    }
    zip.file(file, xml);
  }
  fs.writeFileSync(OUT, await zip.generateAsync({ type: "nodebuffer", compression: "DEFLATE" }));
}

build();
