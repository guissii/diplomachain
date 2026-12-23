# Vidéo de démonstration (5 min maximum)

Préparation : lancer les 4 services (voir README). Enregistrer avec Win+Alt+R (Xbox Game Bar) ou OBS.
Les PDF fictifs sont dans `samples/`.

| Temps | Action | À dire |
|---|---|---|
| 0:00 | Page « Vérifier » | Problème : fraude aux diplômes. Vérification publique sans wallet. |
| 0:30 | Compte Administrateur → Administration | Seules les clés autorisées peuvent émettre. |
| 1:00 | Compte ENSA → Institution : émettre `diplome-amina.pdf` à l'adresse de l'étudiant 1 `0x3C44CdDdB6a900fa2b585dd299e03d12FA4293BC` | Le SHA-256 est calculé dans le navigateur ; seule l'empreinte va on-chain. |
| 2:00 | Compte Étudiant 1 → QR code | Le QR contient seulement l'identifiant. |
| 2:30 | Vérifier : PDF authentique, puis `diplome-amina-falsifie.pdf` | Un seul changement suffit à rendre le document invalide. |
| 3:30 | Institution : révoquer pour fraude, puis revérifier | La révocation est immédiate et tracée. |
| 4:20 | Historique | Chaque action est un événement public. |

# Questions probables et réponses courtes

**Pourquoi ne pas stocker le PDF on-chain ?** Coût en gas, et donnée personnelle impossible à effacer.

**Pourquoi le hash n'est-il pas une donnée personnelle en clair ?** On ne peut pas retrouver le PDF à partir de lui. Il reste cependant pseudonyme : qui possède le PDF peut faire le lien.

**Que fait `verify` si le PDF est modifié ?** L'empreinte diffère : elle retourne `valid = false`, statut `Unknown`, sans révéler d'information.

**Pourquoi `verify` ne coûte-t-elle rien ?** C'est une fonction `view`, appelée en lecture, sans transaction.

**Différence entre `removeIssuer` et `reportCompromised` ?** Le premier retire une clé saine (diplômes conservés). Le second traite un vol : tout ce qui suit la date du vol est invalidé.

**Et si le voleur révoque des diplômes ?** `revokedBy` mémorise l'auteur ; les révocations faites après le vol sont ignorées.

**Où est la protection contre la réentrance ?** Il n'y a aucun appel externe ni transfert d'ether. L'ordre checks puis effects est respecté.

**Qu'est-ce que `Ownable2Step` ?** Le nouveau propriétaire doit accepter le transfert : une faute de frappe ne bloque pas le contrat.

**À quoi sert EIP-712 ici ?** L'institution signe un message lisible et lié à ce contrat ; un tiers paie le gas. Le nonce empêche le rejeu.

**Comment le serveur sait-il qui demande un document ?** Il retrouve l'adresse à partir de la signature, puis lit les droits dans le contrat.

**Pourquoi la structure `Diploma` est-elle ordonnée ainsi ?** Pour regrouper `address`, `uint64` et `enum` dans un même slot de 32 octets.

**Que signifie 96,5 % de couverture des branches ?** Quelques chemins conditionnels ne sont pas pris par les tests ; fonctions et lignes sont à 100 %.

**Avez-vous déployé sur Sepolia ?** Non, la démonstration est sur réseau local, ce que le cahier des charges autorise.

# Conseil
La grille interroge chaque membre sur toutes les parties : lisez `DiplomaRegistry.sol` ligne par ligne et refaites le scénario vous-mêmes.
