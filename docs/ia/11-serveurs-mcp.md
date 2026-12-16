# Pour aller plus loin : serveurs MCP

Pas de code. L'agent principal a expliqué les notions MCP (hôte / client / serveur, tools / resources / prompts, stdio / HTTP) puis, à ma demande, a rédigé une proposition de section 8 du README dans mon style. Sources lues par l'agent : le site modelcontextprotocol.io, le README et `docs/authentication.md` de `@jrmc/adonis-mcp`, le code du projet (`movie.ts`, `movie_follow_service.ts`, `release_alert_service.ts`, `config/auth.ts`).

Un sous-agent a ensuite relu la proposition : faits vs code, faits vs spec MCP et doc du paquet, couverture du sujet, style.

## Prompt envoyé au sous-agent de relecture

Review a README section proposal (in French) for a school assignment. Do NOT edit any file; return findings only.

The assignment's optional part "Pour aller plus loin : les serveurs MCP" asks for research, no code:
1. Comprendre: what an MCP server is and what problem it solves; who talks to whom (user, AI agent, MCP server, app); difference between tools, resources and prompts with a ciné-club example of each; difference with a classic REST API and with a skill; stdio vs HTTP and when to choose each.
2. Imaginer: usage (who, for what); two or three tools each with name, description, parameters, return value; integration (package/SDK, where to put the code, which existing services/models/jobs to reuse); security (how to know which user is asking, which actions NOT to expose and why).

Check, and report each problem with the exact sentence and a suggested fix:
1. Factual accuracy vs the code (files, functions, scopes, model fields, jobs, queues, config, commands).
2. Factual accuracy about MCP (modelcontextprotocol.io) and about the package @jrmc/adonis-mcp (README and docs), and the access-token option of @adonisjs/auth for AdonisJS 7.
3. Coverage of every item of the assignment list.
4. Voice: sentences too polished or AI-written for this student, teaching asides to cut.

## Ce que la relecture a trouvé (corrigé avant insertion)

Faux :

- exemple « préviens-moi quand Avengers : Doomsday sort » : le film sort aujourd'hui (2026-12-16), `follow_movie` renverrait `released`. Remplacé par Sonic 4 (2027-03-24) ;
- « la skill « créer un job » de la section 3 » : pas de skill créée, seulement envisagée ;
- `movies:upcoming` = « des centaines d'appels TMDB » : faux, 5 pages max (`MAX_UPCOMING_PAGES = 5`). C'est `movies:sync --all` qui fait un appel par film (142 en base) ;
- `notify:movie-releases` = « emails à tout le monde » : faux, seulement les abonnés des films qui sortent le jour même ;
- resources « ajoutées par l'appli » : ambigu, c'est l'appli hôte (l'agent), pas le ciné-club.

Manquant :

- CSRF actif (`config/shield.ts`) : la doc du paquet demande d'ajouter `/mcp` dans `exceptRoutes` ;
- access tokens : il faut aussi `DbAccessTokensProvider` sur `User`, une migration `auth_access_tokens` et une page pour créer le token ;
- ordre des middlewares différent avec OAuth (Sesame) : renvoi vers `docs/authentication.md` ;
- `follow_movie` : cas « film introuvable » ;
- sources trop générales : ajout des pages de la spec (serveur, transports) ;
- schéma : agent et client MCP dessinés séparés alors que le texte dit que l'agent contient le client.

Style : phrases slogan ou explicatives raccourcies (« La skill dit comment faire, le MCP donne de quoi faire », « D'où l'importance de la description »…), ajout de « On ».

Vérifié OK : scope `upcoming`, `MovieFollow.alert_sent_at`, comportement de `follow()`, `SendFollowConfirmation` dans la queue `mails`, un seul guard session dans `config/auth.ts`, commandes et annotations du paquet (`@isReadOnly()`, `@isIdempotent()`), `mcp:inspector`, démo adonis-mcp-sesame.

Pas vérifié : `node ace add @jrmc/adonis-mcp` sur ce projet (rien installé), fonctionnement détaillé de Sesame.
