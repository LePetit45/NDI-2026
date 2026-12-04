// MCP server: lets any AI assistant (Claude, ChatGPT, Cursor…) explore the museum and drive a live visit.
// Stateless Streamable HTTP: a fresh server per request, all state lives in the museum data and the visit store.
// Tool names are in English (MCP convention), descriptions in French: they are what the AI reads to choose a tool.

import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js';
import { Router, type Request, type Response } from 'express';
import { z } from 'zod';
import { MUSEUM_YEARS } from '../src/data/schema.ts';
import { getExhibit, listRooms, SEARCH_LIMIT, searchExhibits } from './catalog.ts';
import { ServiceError } from './errors.ts';
import { getVisitState, moveVisitor, openExhibit, spinSlotMachine, type Context } from './tour.ts';

const INSTRUCTIONS = `Musée des Réussites de l'Humanité (2006-2046) : un musée virtuel visité en 360°, comme un Street View.
Il est organisé en salles thématiques (Historique, Ville, Énergie, IA, Espace, Sport) autour d'un hall ; chaque salle a plusieurs positions (points de vue 360°) où sont présentées des expositions (une image et un texte chacune).

Règle importante sur les faits : les expositions datées de 2006 à 2026 présentent des réussites réelles (source "reel", faits vérifiés). Celles de 2027 à 2046 présentent des réussites imaginaires (source "fiction") : présente-les toujours comme des réussites du futur imaginées par le musée, jamais comme des faits réels.

Lecture : list_rooms, search_exhibits, get_exhibit n'ont besoin de rien.
Pilotage en direct : get_visit_state, move_visitor, open_exhibit et spin_slot_machine agissent sur la visite d'une personne qui a le site ouvert. Ils exigent son code de visite (format MUSE-XXXX-XXXX), affiché dans le site ; demande-le-lui si tu ne l'as pas. Ces actions s'exécutent immédiatement sur son écran, avec les transitions du site.
Machine à sous : le hall a une machine à sous qui envoie le visiteur dans une salle tirée au hasard. spin_slot_machine la fait jouer pour lui, quand il veut jouer, tenter sa chance ou se laisser surprendre ; la salle tirée est dans le résultat.`;

const VisitCode = z
  .string()
  .trim()
  .min(1)
  .max(40)
  .describe('Code de visite affiché dans le site du musée, au format MUSE-XXXX-XXXX (majuscules et tirets facultatifs).');
const Id = (what: string) => z.string().trim().min(1).max(80).describe(what);
const Year = z.int().min(MUSEUM_YEARS.min).max(MUSEUM_YEARS.max);

const READ_ONLY = { readOnlyHint: true, openWorldHint: false } as const;
const VISIT_ACTION = { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false } as const;

export function createMcpServer(ctx: Context): McpServer {
  const server = new McpServer({ name: 'musee-reussites', title: "Musée des Réussites de l'Humanité", version: '0.1.0' }, { instructions: INSTRUCTIONS });

  server.registerTool(
    'list_rooms',
    {
      title: 'Lister les salles',
      description:
        "Liste les salles du musée avec, pour chacune : son accroche, ses positions (points de vue 360°, avec leur identifiant) et le nombre d'expositions. À appeler en premier pour connaître le plan du musée et les identifiants des salles et positions.",
      annotations: READ_ONLY,
    },
    () => run(() => listRooms(ctx.museum)),
  );

  server.registerTool(
    'search_exhibits',
    {
      title: 'Rechercher des expositions',
      description: `Recherche des expositions du musée. Tous les critères sont facultatifs et se combinent : texte libre (cherché dans le titre, les auteurs, le résumé et l'anecdote, sans tenir compte des accents), salle, période. Sans texte, les résultats sont triés par année croissante. Renvoie pour chaque exposition : identifiant, titre, année, source ("reel" ou "fiction"), salle et position. Utilise get_exhibit pour la fiche complète. Au plus ${SEARCH_LIMIT.max} résultats ; "total" donne le nombre réel de correspondances.`,
      inputSchema: {
        text: z.string().trim().max(200).optional().describe('Mots à chercher, par ex. "solaire" ou "Mars".'),
        room: z.string().trim().max(60).optional().describe('Identifiant ou nom de la salle, par ex. "energie" ou "Énergie".'),
        yearMin: Year.optional().describe(`Année minimale incluse (${MUSEUM_YEARS.min} à ${MUSEUM_YEARS.max}).`),
        yearMax: Year.optional().describe(`Année maximale incluse (${MUSEUM_YEARS.min} à ${MUSEUM_YEARS.max}).`),
        limit: z.int().min(1).max(SEARCH_LIMIT.max).optional().describe(`Nombre maximal de résultats (${SEARCH_LIMIT.default} par défaut).`),
      },
      annotations: READ_ONLY,
    },
    (args) => run(() => searchExhibits(ctx.museum, args)),
  );

  server.registerTool(
    'get_exhibit',
    {
      title: "Fiche d'une exposition",
      description:
        "Renvoie la fiche complète d'une exposition : titre, année, auteurs ou origine, résumé, anecdote (« Le saviez-vous ? »), source (\"reel\" : fait vérifié ; \"fiction\" : réussite imaginaire, à présenter comme telle) et emplacement (salle, position, angle de la vitrine).",
      inputSchema: { id: Id("Identifiant de l'exposition, obtenu avec search_exhibits ou get_visit_state.") },
      annotations: READ_ONLY,
    },
    ({ id }) => run(() => getExhibit(ctx.museum, id)),
  );

  server.registerTool(
    'get_visit_state',
    {
      title: 'État de la visite',
      description:
        "Indique où se trouve le visiteur en ce moment : salle, position, fiche ouverte, exposition qu'il a devant lui (si son navigateur l'a signalée), expositions présentées à cette position et sorties possibles. \"connected\" dit si le site est ouvert. Utile pour répondre à « Qu'est-ce que je regarde ? » ou commenter sa visite.",
      inputSchema: { code: VisitCode },
      annotations: READ_ONLY,
    },
    ({ code }) => run(() => getVisitState(ctx, code)),
  );

  server.registerTool(
    'move_visitor',
    {
      title: 'Déplacer le visiteur',
      description:
        "Déplace le visiteur en direct dans le musée, avec la transition habituelle. La destination peut être : une salle (il arrive à son entrée), une position, ou une exposition (il est placé devant sa vitrine et la regarde). Ferme la fiche ouverte. Échoue si le visiteur n'a pas le site ouvert.",
      inputSchema: {
        code: VisitCode,
        destination: Id(
          "Identifiant d'une salle ou d'une position (voir list_rooms) ou d'une exposition (voir search_exhibits), par ex. \"energie\", \"espace-fond\" ou \"perovskite\".",
        ),
      },
      annotations: VISIT_ACTION,
    },
    ({ code, destination }) => run(() => moveVisitor(ctx, code, destination)),
  );

  server.registerTool(
    'open_exhibit',
    {
      title: 'Ouvrir une fiche',
      description:
        "Ouvre chez le visiteur la fiche d'une exposition. S'il n'est pas devant sa vitrine, il y est d'abord emmené. Échoue si le visiteur n'a pas le site ouvert.",
      inputSchema: { code: VisitCode, id: Id("Identifiant de l'exposition.") },
      annotations: VISIT_ACTION,
    },
    ({ code, id }) => run(() => openExhibit(ctx, code, id)),
  );

  server.registerTool(
    'spin_slot_machine',
    {
      title: 'Jouer à la machine à sous',
      description:
        "Fait jouer le visiteur à la machine à sous du hall, en direct sur son écran : il est amené devant la machine, le levier s'abaisse, les trois rouleaux tournent et s'arrêtent sur une même salle thématique, tirée au hasard par le serveur (tu ne peux pas la choisir : pour une salle précise, utilise move_visitor). Quelques secondes plus tard, il arrive à l'entrée de cette salle. Renvoie la salle tirée. Échoue si le visiteur n'a pas le site ouvert.",
      inputSchema: { code: VisitCode },
      annotations: { ...VISIT_ACTION, idempotentHint: false },
    },
    ({ code }) => run(() => spinSlotMachine(ctx, code)),
  );

  return server;
}

/** Runs a service function and turns its result, or its ServiceError, into a tool result. */
function run(fn: () => unknown): CallToolResult {
  try {
    return { content: [{ type: 'text', text: JSON.stringify(fn(), null, 2) }] };
  } catch (e) {
    if (e instanceof ServiceError) return { isError: true, content: [{ type: 'text', text: e.message }] };
    throw e;
  }
}

/** Express router for POST /mcp (stateless: GET and DELETE are not used). */
export function mcpRouter(ctx: Context): Router {
  const router = Router();

  router.post('/', async (req: Request, res: Response) => {
    const server = createMcpServer(ctx);
    const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true });
    res.on('close', () => {
      void transport.close();
      void server.close();
    });
    await server.connect(transport);
    await transport.handleRequest(req, res, req.body);
  });

  router.all('/', (_req, res) => {
    res
      .status(405)
      .set('Allow', 'POST')
      .json({ jsonrpc: '2.0', error: { code: -32000, message: 'Method not allowed: use POST.' }, id: null });
  });

  return router;
}
