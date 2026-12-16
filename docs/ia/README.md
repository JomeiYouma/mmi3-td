# Échanges avec les agents IA

Méthode (voir `AGENTS.md`) : l'agent principal explique l'étape, puis rédige un prompt pour un sous-agent qui code et vérifie. L'agent principal relit le code et refait une vérif. Le README passe par moi, avec une passe de revue par un autre sous-agent.

Un fichier par sous-agent : le prompt envoyé, les commandes lancées, le rapport rendu.

| Fichier | Quoi |
| --- | --- |
| [01-etape-1-installer-la-queue.md](01-etape-1-installer-la-queue.md) | Étape 1 : installer `@adonisjs/queue` |
| [02-etape-2-service-de-synchro.md](02-etape-2-service-de-synchro.md) | Étape 2 : service de mise à jour d'un film |
| [03-etape-3-jobs-de-synchro.md](03-etape-3-jobs-de-synchro.md) | Étape 3 : jobs `SyncMovie` / `SyncAllMovies` |
| [03b-revue-readme-etape-3.md](03b-revue-readme-etape-3.md) | Revue du README, étape 3 |
| [04-etape-4-planification.md](04-etape-4-planification.md) | Étape 4 : planif à 3h |
| [04b-revue-readme-etape-4.md](04b-revue-readme-etape-4.md) | Revue du README, étape 4 |
| [05-etape-5-commande-movies-sync.md](05-etape-5-commande-movies-sync.md) | Étape 5 : commande `movies:sync` |
| [05b-revue-readme-etape-5.md](05b-revue-readme-etape-5.md) | Revue du README, étape 5 |
| [06-etape-6-prochaines-sorties.md](06-etape-6-prochaines-sorties.md) | Étape 6 : import des prochaines sorties |
| [06c-correction-date-de-sortie-fr.md](06c-correction-date-de-sortie-fr.md) | **Corrigé** : la synchro écrasait la date de sortie FR (voir README, section 6) |
| [06b-revue-readme-etape-6.md](06b-revue-readme-etape-6.md) | Revue du README, étape 6 |
| [07-etape-7-prochainement-au-cinema.md](07-etape-7-prochainement-au-cinema.md) | Étape 7 : section « Prochainement au cinéma » |
| [07b-revue-readme-etape-7.md](07b-revue-readme-etape-7.md) | Revue du README, étape 7 |
| [08-etape-8-suivre-un-film.md](08-etape-8-suivre-un-film.md) | Étape 8 : suivre un film + email de confirmation |
| [08b-revue-readme-etape-8.md](08b-revue-readme-etape-8.md) | Revue du README, étape 8 |
| [09-etapes-9-10-alertes-de-sortie.md](09-etapes-9-10-alertes-de-sortie.md) | Étapes 9 et 10 : alertes de sortie + `notify:movie-releases` |
| [09b-revue-readme-etapes-9-10.md](09b-revue-readme-etapes-9-10.md) | Revue du README, étapes 9 et 10 |
| [10-bonus-erreurs-typescript.md](10-bonus-erreurs-typescript.md) | Bonus : les 2 erreurs TypeScript du projet de départ |
| [11-serveurs-mcp.md](11-serveurs-mcp.md) | Pour aller plus loin : serveurs MCP, proposition et relecture |

Ceux où une proposition a été corrigée : `06c` (date de sortie), les revues `03b` à `09b` (phrases fausses ou trop rédigées dans le README, corrigées avant commit), et `11` (proposition MCP : 5 erreurs de fait corrigées avant insertion).
