# Spécification : Musée des Réussites de l'Humanité (2006-2046)

> Statut : **v0.2**, à relire par l'équipe.
> Les décisions encore ouvertes sont listées à la fin, dans « Questions ouvertes ».

## 1. Vision

Un musée virtuel, visitable comme un Street View, qui expose les inventions, découvertes et innovations de l'Humanité entre 2006 et 2046. Le visiteur se déplace librement de position en position dans des salles thématiques et consulte des fiches sur les objets exposés.

Un **guide IA** l'accompagne dans le site. Le musée est aussi **branché sur les assistants IA du marché** via un serveur MCP : on peut interroger le musée depuis Claude, ChatGPT, Cursor… et même **piloter sa visite en direct** (« emmène-moi voir les inventions du sport »).

Priorités, dans l'ordre :

1. **Effet « waouh » visuel** : immersion, transitions soignées.
2. **Serveur MCP** réellement intégré au site, utile et sécurisé.
3. **Qualité technique** : code propre, performances, responsive mobile.

## 2. Glossaire

| Terme | Définition |
|---|---|
| **Salle** | Espace thématique du musée (ex. « Énergie »). Contient une ou plusieurs positions. |
| **Position** | Point de vue 360° dans une salle. Correspond à un panorama. |
| **Lien** | Passage d'une position à une autre, affiché comme une flèche dans la vue 360°. |
| **Invention** | Objet exposé, décrit par une fiche (titre, année, auteurs, textes, visuel). |
| **Vitrine** | Emplacement d'une invention dans une position (angle de vue où elle apparaît). |
| **Visite** | Session d'un visiteur dans son navigateur, identifiée par un code de visite. |
| **Code de visite** | Code court affiché dans le site (ex. `MUSE-4821`) qui permet à une IA de piloter cette visite et seulement celle-ci. |

## 3. Contenu du musée

### 3.1 Salles

- Un **hall d'accueil**, point de départ et d'arrivée de la visite.
- **6 salles thématiques** de même niveau : **Historique**, **Énergie**, **IA**, **Espace**, **Sport**, **Ville**.
- Elles se visitent **en boucle, dans cet ordre** : hall → Historique → Énergie → IA → Espace → Sport → Ville → hall. La sortie de chaque salle mène à l'entrée de la suivante ; le hall n'a que deux portes (vers Historique et depuis Ville).
- Le contenu précis de chaque salle est défini par l'équipe (voir Questions ouvertes).

### 3.2 Positions

- **3 positions par salle en moyenne** (~19 panoramas avec le hall). Une salle peut en avoir plus ou moins.
- Le nombre de salles, de positions et de liens n'est **jamais codé en dur** : tout est décrit dans les données (§ 6). Ajouter une position = ajouter un panorama + une entrée dans les données.
- Les liens suivent le parcours en boucle (§ 3.1) et peuvent être empruntés dans les deux sens. Pour sauter directement à une position, le visiteur utilise le plan (V8).

### 3.3 Inventions

- Mélange **réel + fiction** :
  - **2006-2026** : vraies réussites, avec des faits vérifiés ;
  - **2027-2046** : inventions imaginaires, crédibles ou décalées.
- Chaque fiche contient :

| Champ | Obligatoire | Exemple |
|---|---|---|
| Titre | oui | Ciseaux génétiques CRISPR-Cas9 |
| Année | oui | 2012 |
| Auteurs / origine | oui | Emmanuelle Charpentier et Jennifer Doudna |
| Résumé | oui | 2-3 phrases |
| Anecdote (« Le saviez-vous ? ») | oui | 1-2 phrases |
| Visuel | non | image de la fiche |
| Source | oui, interne | `reel` ou `fiction` (non affiché, sert à l'équipe et au guide IA) |

- Une invention est exposée dans **une** salle, à **une** vitrine.
- Textes et visuels peuvent être produits avec de l'IA. Les faits réels sont relus par un humain.

## 4. Expérience de visite (site web)

### 4.1 Fonctionnalités

| ID | Fonctionnalité | Détail |
|---|---|---|
| V1 | Écran d'accueil | Titre, accroche, bouton « Entrer ». Le premier panorama charge en arrière-plan. |
| V2 | Vue 360° | Glisser (souris / doigt) pour regarder autour, pincer ou molette pour zoomer. |
| V3 | Déplacement | Flèches au sol vers les positions liées. Infobulle : salle + nom de la position cible. |
| V4 | Transition de déplacement | La caméra tourne vers la porte en avançant (zoom), un voile flou couvre le changement d'image, puis la caméra recule à l'arrivée. On arrive en regardant dans le sens de la marche. |
| V5 | Annonce de salle | En entrant dans une nouvelle salle : grand titre animé + accroche. |
| V6 | Vitrines | Marqueurs cliquables sur les inventions, superposés au panorama. |
| V7 | Fiche | Panneau latéral (desktop) ou panneau du bas (mobile), avec animation d'ouverture. Fermeture par bouton, `Échap` ou changement de position. |
| V8 | Plan | Plan cliquable de toutes les salles et positions, en blanc : position courante mise en évidence (halo), positions déjà visitées pleines, mémorisées dans le navigateur. Nom d'une position au survol. Clic = saut direct. Desktop : mini-carte toujours affichée à droite. Mobile : bouton rond blanc en bas à gauche qui ouvre le plan. |
| V9 | ~~Menu des salles~~ | Retiré : le plan (V8) donne déjà un accès direct à chaque position. |
| V10 | Liens profonds | Chaque position a une URL (`/#energie-entree`), partageable. |
| V11 | Code de visite | Affiché discrètement dans l'interface, copiable, avec une aide « Pilotez votre visite depuis votre IA ». |
| V12 | Guide IA | Chat intégré au site (§ 5). |
| V13 | Pilotage en direct | Le site exécute en temps réel les ordres reçus via le MCP ou le guide : déplacement, ouverture de fiche (§ 5.4). |

### 4.2 Direction artistique

- Un musée **comme on en trouve aujourd'hui**, avec une **légère touche de modernité** : murs clairs, sols bois ou béton ciré, lumière naturelle (verrières), volumes simples, cartels sobres.
- Interface claire, typographie de musée (lisible, élégante), une couleur d'accent par salle.
- Les animations restent élégantes et discrètes. Pas d'esthétique « néon / science-fiction » (contrairement au POC).

### 4.3 Exigences transverses

- **Responsive** : expérience complète sur mobile (tactile, portrait), tablette et desktop.
- **Langue** : français uniquement.
- **Animations réduites** : `prefers-reduced-motion` respecté (transitions raccourcies, sans zoom).
- **Performances** : panoramas en WebP. Le panorama de la position suivante est préchargé. Objectif : écran d'accueil interactif en moins de 3 s en 4G.

## 5. Intelligence artificielle

### 5.1 Principe

Une seule logique métier, deux portes d'entrée :

```
Assistant IA externe (Claude, ChatGPT, Cursor…) ──┐
                                                  ├──► Serveur MCP (HTTP) ──► données du musée + visites en cours
Guide IA du site (chat) ── OpenRouter ────────────┘
```

Le guide IA du site est un **client du même serveur MCP** : tout ce que fait le guide, une IA externe peut le faire, et inversement.

### 5.2 Serveur MCP

- Intégré au serveur du site (même application, même données), **pas une démo séparée**.
- Transport **HTTP** (Streamable HTTP), exposé publiquement en HTTPS, par exemple sur `https://<domaine>/mcp`.
- **Sans authentification** : n'importe quel client MCP peut se brancher et consulter le musée, comme on consulte le site. Agir sur une visite exige son code de visite (§ 5.4). Le serveur est protégé contre les abus par une limitation de débit (§ 5.5).
- Noms des tools en anglais (convention MCP), **descriptions en français, précises** : c'est ce que l'IA lit pour choisir quel tool appeler.

Tools prévus (au moins 3, dont au moins un qui agit) :

| Tool | Type | Paramètres | Rôle |
|---|---|---|---|
| `list_rooms` | lecture | aucun | Salles du musée avec leurs positions et le nombre d'expositions. |
| `search_exhibits` | lecture | texte libre, salle, période (années min/max) : tous optionnels | Recherche d'expositions ; renvoie titre, année, salle et identifiant. |
| `get_exhibit` | lecture | identifiant | Fiche complète d'une exposition et son emplacement (salle, position). |
| `get_visit_state` | lecture | code de visite | Où se trouve le visiteur et quelle fiche est ouverte. Permet à l'IA de commenter ce qu'il regarde. |
| `move_visitor` | **action** | code de visite, destination (salle, position ou exposition) | Déplace le visiteur en direct, avec la transition habituelle, et le fait regarder vers la vitrine si la cible est une exposition. |
| `open_exhibit` | **action** | code de visite, identifiant | Ouvre la fiche d'une exposition chez le visiteur (en l'y emmenant si besoin). |
| `spin_slot_machine` | **action** | code de visite | Fait jouer la machine à sous du hall chez le visiteur : le serveur tire une salle thématique au hasard, les rouleaux s'arrêtent dessus et le visiteur y est emmené. |

Scénarios de démonstration visés :

- « Quelles expositions du sport datent d'après 2035 ? » → `search_exhibits`
- « Emmène-moi voir la plus vieille exposition de la salle Énergie » → `search_exhibits` puis `move_visitor`
- « Qu'est-ce que je regarde, là ? » → `get_visit_state` puis `get_exhibit`
- « Je ne sais pas où aller, fais-moi tenter ma chance » → `spin_slot_machine`
- Une IA externe fait la visite guidée sur l'écran du visiteur, salle après salle.

### 5.3 Guide IA du site

- Panneau de chat dans le site, ouvert par un bouton, utilisable sur mobile.
- **Modèle via OpenRouter**, choisi par configuration (variable d'environnement). Il doit bien gérer l'appel de tools et répondre vite ; le choix se fera par des tests comparatifs. La clé API reste **côté serveur**.
- Le guide est automatiquement associé à la visite en cours : il connaît le code de visite sans que le visiteur ait à le saisir.
- Il répond **à partir des données du musée** (via les tools). Il ne présente jamais une invention fictive comme un fait réel daté d'avant 2026.
- **Personnalité** : assistant au ton neutre et amical, presque « bon pote ». Il **tutoie** le visiteur. Détendu et complice, sans jargon, mais toujours juste sur les faits. Prompt système dans un fichier versionné.
- Il **ne parle que si on lui parle** : le chat reste fermé et silencieux tant que le visiteur ne l'ouvre pas.
- La **conversation est conservée dans le navigateur** (rechargement de la page, retour sur le site) et renvoyée au serveur à chaque message. Le serveur ne stocke pas les conversations.
- Réponses en streaming. Français uniquement.

### 5.4 Pilotage en direct

- À l'ouverture, chaque navigateur crée une **visite** sur le serveur et reçoit un **code de visite** (ex. `MUSE-4821`).
- Le navigateur garde un canal temps réel ouvert avec le serveur (Server-Sent Events) pour recevoir les ordres, et lui envoie sa position courante.
- Un ordre reçu (déplacement, ouverture de fiche) est exécuté **immédiatement, sans confirmation**, avec les mêmes transitions qu'une navigation manuelle.
- Une visite expire après une période d'inactivité (ex. 2 h). Un code expiré ou inconnu renvoie une erreur claire à l'IA.
- Le code de visite est conservé dans le navigateur : au rechargement, le site reprend la même visite. Si elle a expiré (ou si le serveur a redémarré), le site en crée une nouvelle et affiche le nouveau code.

### 5.5 Sécurité

| Risque | Mesure |
|---|---|
| Piloter la visite de quelqu'un d'autre | Les tools d'action exigent un code de visite valide. Codes aléatoires, non énumérables, à durée de vie limitée. |
| Entrées invalides | Tous les paramètres sont validés par schéma (ex. zod). Les identifiants doivent exister dans les données. Longueurs maximales sur les textes. |
| Destruction ou modification du contenu | Aucun tool n'écrit dans le contenu du musée. Les seules actions possibles touchent une visite. |
| Saturation (DDoS, robots) | Limitation de débit **par IP** sur toutes les routes publiques : site, API, MCP, guide IA. Nombre maximal de connexions temps réel (SSE) et de visites actives par IP. Taille maximale des requêtes. Limitation possible aussi au niveau du reverse proxy. |
| Abus et coûts du guide IA | Limite plus stricte par IP et par visite sur le chat, taille maximale des messages, de l'historique envoyé et des réponses, plafond de dépense configuré sur OpenRouter. |
| Injection de prompt | Le contenu exposé est écrit par l'équipe (pas par les visiteurs). Le prompt système du guide demande de traiter les résultats des tools comme des données. Les messages du visiteur ne peuvent déclencher que les actions limitées à sa propre visite. |
| Fuite de secrets | Clé OpenRouter uniquement dans les variables d'environnement du serveur, jamais envoyée au navigateur ni versionnée. |

### 5.6 Documentation MCP

Un README dédié explique comment brancher le serveur depuis Claude (connecteur personnalisé), Claude Code (`claude mcp add --transport http …`), Cursor et MCP Inspector, avec des exemples de requêtes à tester.

## 6. Données

- Le contenu du musée est versionné dans le dépôt, dans `src/data/` : source unique de vérité.
  - `museum.json` : titre, sous-titre, position de départ et **ordre des salles**.
  - `rooms/<id>.json` : **un fichier par salle**, avec la salle, ses positions et les inventions qui y sont exposées. Le nom du fichier est l'identifiant de la salle.
- Ajouter une salle = créer son fichier et ajouter son identifiant dans `museum.json`.
- Les liens entre salles se font par identifiant de position (`"to": "sport-fond"`) : les identifiants de positions et d'inventions sont uniques dans tout le musée.
- Les données sont lues par le serveur, qui les sert au site (`/api/museum`) et les utilise pour les tools MCP. Modifier le contenu = modifier les fichiers, puis redéployer.
- Elles sont **validées automatiquement** (schéma + cohérence) au démarrage et dans la CI (`npm run check:data`) : chaque salle listée a son fichier, liens vers des positions existantes, liens retour présents, vitrines vers des inventions existantes, identifiants uniques. Les erreurs indiquent le fichier concerné.
- Angles en degrés, `pitch` = 0 à l'horizon. Pour une position avec un vrai panorama, `yaw` se mesure sur l'image (0 = centre de l'image, positif vers la droite) : les portes et vitrines s'y calent. Pour un panorama provisoire, `yaw` = direction sur le plan (0 = haut du plan), et un lien sans `yaw` pointe vers sa cible sur le plan.
- Une invention est exposée à une seule vitrine (`markers` d'une position), mais cette vitrine se voit souvent depuis les autres positions de la salle : `visible` liste, pour une position, les vitrines des autres positions de sa salle qu'on y aperçoit, avec leur angle sur ce panorama. Elles sont cliquables comme les siennes.

Structure :

```jsonc
// src/data/museum.json
{ "meta": { "title": "…", "subtitle": "…", "startNode": "hall" },
  "rooms": ["hall", "historique", "energie", "ia", "espace", "sport", "ville"] }

// src/data/rooms/energie.json
{ "id": "energie", "kind": "theme", "name": "Énergie", "tagline": "…", "color": "#d39b2a",
  "entryNode": "energie-entree",
  "nodes": [{ "id": "energie-entree", "name": "…",
              "panorama": "/panoramas/energie-entree.webp",
              "plan": { "x": 66, "y": 59 },
              "links":   [{ "to": "hall" }, { "to": "energie-fond", "yaw": 36 }],
              "markers": [{ "item": "essor-photovoltaique", "yaw": -54, "pitch": 4 }] }],
  "items": [{ "id": "essor-photovoltaique", "title": "…", "year": 2008, "authors": "…",
              "summary": "…", "anecdote": "…", "image": null, "source": "reel" }] }
```

## 7. Panoramas

### 7.1 Format

- Image **équirectangulaire 2:1**, 4096 × 2048 minimum, 8192 × 4096 visé si le poids reste raisonnable. WebP, ~1-3 Mo.
- Les panoramas montrent des **salles vides** (architecture, lumière, socles et cimaises vides). Les inventions sont **superposées par le site** (vitrines, cartels, visuels) à partir des données. Changer le contenu ne demande donc jamais de refaire une image.
- Chaque panorama a sa propre orientation : les angles des portes et des vitrines sont relevés sur l'image (§ 6). À l'arrivée par une porte, le visiteur regarde à l'opposé de la porte par laquelle il est entré, donc dans le sens de la marche.

### 7.2 Production

- Méthode retenue, **à valider par un test sur une salle** : salles construites dans **Blender, pilotées par Claude Code via un serveur MCP Blender**. La scène de chaque salle est un script versionné ; chaque position est une caméra 360° (équirectangulaire), rendue en image.
- Avantages : cohérence parfaite entre les positions d'une salle, ajout d'une position = ajout d'une caméra.
- Plan B si le test échoue : génération IA de panoramas 360° de salles vides.
- Les panoramas provisoires générés par le code (POC) restent utilisables tant qu'une salle n'a pas son image.

## 8. Architecture technique

| Brique | Choix |
|---|---|
| Front | Vite + TypeScript (sans framework), Photo Sphere Viewer 5 (Virtual Tour, Markers), GSAP |
| Serveur | Node.js + TypeScript : sert le site buildé, l'API (`/api`), le flux temps réel (SSE) et le MCP (`/mcp`) |
| MCP | SDK officiel TypeScript (`@modelcontextprotocol/sdk`), transport Streamable HTTP |
| Guide IA | OpenRouter (API compatible OpenAI) avec appel de tools |
| Données | `src/data/museum.json` + un fichier JSON par salle, versionnés ; visites en cours en mémoire (pas de base de données) |
| Déploiement | Image Docker + `docker-compose.yml`, stack Portainer en GitOps sur la branche `main`, HTTPS assuré par le reverse proxy existant |

Variables d'environnement (à compléter) : `PUBLIC_URL`, `OPENROUTER_API_KEY`, `OPENROUTER_MODEL`, `VISIT_TTL_MINUTES`, `RATE_LIMIT_*`.

## 9. Hors périmètre

Non prévu dans cette version :

- visites guidées scénarisées (parcours prédéfinis) ;
- collections insolites et expositions éphémères ;
- ajout ou modification de contenu par une IA ou par les visiteurs (livre d'or, fiches) ;
- déplacement 3D libre (type jeu vidéo) ;
- autre langue que le français ;
- comptes utilisateurs.

## 10. Questions ouvertes

| # | Sujet | Qui / quand |
|---|---|---|
| Q1 | Contenu de chaque salle : liste des inventions, nombre total visé, nombre par position | Équipe |
| Q2 | Rôle de la salle Historique | Équipe |
| Q3 | Validation de la méthode Blender + MCP sur une salle test | Premier chantier technique |
| Q4 | Modèle OpenRouter (tests comparatifs sur l'appel de tools et la vitesse) et plafond de dépense | Équipe |
| Q5 | Nom de domaine et URL publique du MCP | Équipe |
| Q6 | Nom du guide IA (s'il en a un) | Équipe |
| Q7 | Plan du musée : disposition réelle des salles autour du hall | Avec Q1 et Q3 |
