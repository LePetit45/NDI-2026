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

## Démarrer

Prérequis : Node.js 22.12 ou plus récent (`nvm use` lit le fichier `.nvmrc`).

```bash
npm install
npm run dev
```

| Commande | Effet |
|---|---|
| `npm run dev` | Serveur de dev sur http://localhost:5173 (ajouter `-- --host` pour tester sur un téléphone du même réseau) |
| `npm run build` | Vérification des types puis build statique dans `dist/` |
| `npm run preview` | Sert le build localement |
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
  ui/              Interface (fiches, plan, navigation)
```

## Déploiement

Site statique : le dossier `dist/` peut être déployé tel quel sur Vercel ou Netlify (commande de build `npm run build`, dossier de sortie `dist`).
