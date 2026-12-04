# NDI 2026 : Musée des Réussites de l'Humanité (2006-2046)

Musée virtuel des inventions, découvertes et innovations de 2006 à 2046, visitable comme un Street View : salles thématiques, déplacement libre entre positions, objets cliquables qui ouvrent une fiche.

> La documentation du projet est dans [`docs/`](docs/).
> Un prototype fonctionnel (viewer 360°, transitions, fiches, plan) est sur la branche [`poc`](../../tree/poc).

## Stack

| Rôle | Outil |
|---|---|
| Build / serveur de dev | [Vite](https://vite.dev/) |
| Langage | TypeScript (sans framework) |
| Visite 360° | [Photo Sphere Viewer 5](https://photo-sphere-viewer.js.org/) : `core`, `virtual-tour-plugin`, `markers-plugin` |
| Rendu 3D (utilisé par Photo Sphere Viewer) | three.js **0.185.1**, version fixée pour correspondre à celle de Photo Sphere Viewer |
| Animations et transitions | [GSAP](https://gsap.com/) |
| Serveur (site, API, temps réel, MCP) | Node.js + [Express](https://expressjs.com/), [SDK MCP officiel](https://github.com/modelcontextprotocol/typescript-sdk) |

## Démarrer

Prérequis : Node.js 22.12 ou plus récent (`nvm use` lit le fichier `.nvmrc`).

```bash
npm install
npm run dev:server   # API + MCP (terminal 1)
npm run dev          # site (terminal 2)
```

| Commande | Effet |
|---|---|
| `npm run dev` | Site en dev sur http://localhost:5173 (ajouter `-- --host` pour tester sur un téléphone du même réseau). `/api` et `/mcp` sont relayés vers le serveur |
| `npm run dev:server` | Serveur API + MCP sur http://localhost:3000, redémarre à chaque modification |
| `npm test` | Tests du serveur |
| `npm run build` | Vérification des données et des types puis build du site dans `dist/` |
| `npm start` | Serveur de production : site buildé + API + MCP sur un seul port |
| `npm run preview` | Sert le build du site seul |
| `npm run typecheck` | Vérification des types seule |

## Arborescence

```
docs/              Documentation du projet
public/
  panoramas/       Panoramas équirectangulaires 2:1 (WebP/JPEG)
  images/          Visuels des fiches
src/
  main.ts          Point d'entrée
  style.css        Styles globaux
  data/            Données du musée (salles, positions, fiches)
  viewer/          Visite 360° (Photo Sphere Viewer)
  ui/              Interface (fiches, plan, navigation, code de visite)
  live/            Visite en direct : code de visite, canal temps réel, ordres des IA
server/            Serveur : site, API, visites en direct (SSE), serveur MCP
```

Brancher une IA sur le musée : voir [`docs/mcp.md`](docs/mcp.md).

## Déploiement

Un seul processus Node sert le site, l'API et le MCP : `npm ci && npm run build && npm start`. Configuration par variables d'environnement, voir [`docs/server.md`](docs/server.md#configuration).

En production, le conteneur Docker est déployé par Portainer depuis `main` : `docker compose up --build` pour le lancer en local. Voir [`docs/deployment.md`](docs/deployment.md).
