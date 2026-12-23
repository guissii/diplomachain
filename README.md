# DiplomaChain

Émission et vérification de diplômes sur blockchain (projet de fin de module, ENSA de Fès).

## Prérequis
Node.js 22, npm, Git. Google Chrome pour `npm run demo`. MetaMask facultatif (des comptes de démonstration sont proposés en local).

## Installation
```powershell
npm install
npm --prefix web install
```

## Lancement (un terminal par commande)
```powershell
npm run node
```
```powershell
npm run deploy:local
```
```powershell
npm run server
```
```powershell
npm run web
```
Ouvrir http://localhost:5173. Après un redémarrage du nœud : relancer `deploy:local` et vider `server/data`.

## Comptes de démonstration (réseau local)
| N° | Rôle |
|----|------|
| 0 | Administrateur |
| 1 | ENSA (émetteur) |
| 2 | Étudiant 1 |
| 3 | Nouvelle clé ENSA (rotation) |
| 4 | Étudiant 2 |

Les clés des comptes Hardhat sont publiques : ne jamais les utiliser sur un réseau réel.

Avec MetaMask : réseau `http://127.0.0.1:8545`, chaîne `31337`.

## Tests
```powershell
npm test
```
```powershell
npm run coverage
```

## Scénario automatique avec captures
Arrêter d'abord les services (ports 8545, 4000, 5173). Le script efface `server/data`.
```powershell
npm run demo
```
Résultats : `docs/captures/` et diplômes fictifs dans `samples/`.

## Sepolia (non testé)
Copier `.env.example` en `.env`, le remplir, puis :
```powershell
npm run deploy:sepolia
```
Définir ensuite `VITE_RPC_URL` (dApp, fichier `web/.env`) et `RPC_URL` (serveur).

## Structure
| Dossier | Contenu |
|---------|---------|
| `contracts/` | `DiplomaRegistry.sol` |
| `test/` | Tests Hardhat |
| `scripts/` | Déploiement et démonstration |
| `server/` | Stockage off-chain |
| `web/` | dApp React |
| `docs/` | Rapport, dossier J1, présentation, guide de soutenance |

## Documents
`node docs/build.js` régénère le rapport et `node docs/slides.js` la présentation (les noms des membres sont dans ces deux fichiers). `docs/topdf.ps1` produit les PDF avec Microsoft Word.
