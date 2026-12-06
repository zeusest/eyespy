import 'dotenv/config';
import express, { NextFunction, Request, Response } from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;

function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY is not configured on the server.');
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

const pointSchema = {
  type: Type.OBJECT,
  properties: {
    x: {
      type: Type.NUMBER,
      description: 'Horizontal coordinate from 0 (left edge) to 1000 (right edge).',
    },
    y: {
      type: Type.NUMBER,
      description: 'Vertical coordinate from 0 (top edge) to 1000 (bottom edge).',
    },
  },
  required: ['x', 'y'],
};

const pareidoliaResponseSchema = {
  type: Type.OBJECT,
  properties: {
    sceneSubject: {
      type: Type.STRING,
      description: 'Brief name of the actual real-world object, surface, cloud, or scene photographed (2-5 words).',
    },
    patterns: {
      type: Type.ARRAY,
      description:
        '3 to 6 distinct pareidolia options/interpretations perceived in the image contours, lines, shadows, and textures—spanning multiple possibilities of what the object/scene could be (faces, animals, figures, or objects). Order strongest match first, followed by creative alternative readings.',
      items: {
        type: Type.OBJECT,
        properties: {
          category: {
            type: Type.STRING,
            description: 'Must be one of: "face", "animal", "object", or "figure".',
          },
          characterName: {
            type: Type.STRING,
            description:
              'Playful 2-4 word name for this interpretation (e.g., "Wise Bark Owl", "Grumpy Forest Troll", "Sleeping Fox", "Carved Totem Mask").',
          },
          expression: {
            type: Type.STRING,
            description:
              'One or two word mood, pose, or vibe (e.g., "Surprised", "Soaring", "Watchful", "Mischievous", "Charging").',
          },
          objectParts: {
            type: Type.STRING,
            description:
              'Specific physical lines, edges, crevices, and textures that form this interpretation (e.g., "Vertical bark cracks frame the beak while knot hollows form wide eyes").',
          },
          caption: {
            type: Type.STRING,
            description:
              'Short, witty 1-sentence shareable caption describing what this option reveals.',
          },
          boundingBox: {
            type: Type.OBJECT,
            properties: {
              ymin: { type: Type.NUMBER },
              xmin: { type: Type.NUMBER },
              ymax: { type: Type.NUMBER },
              xmax: { type: Type.NUMBER },
            },
            required: ['ymin', 'xmin', 'ymax', 'xmax'],
          },
          outerContour: {
            type: Type.ARRAY,
            description:
              '16 to 34 ordered clockwise points tightly hugging real visible edges, crevices, shadow boundaries, and silhouette notches (ears, horns, hair tufts, beaks, wings, paws, chin, collars, fins). Never trace a loose generic oval.',
            items: pointSchema,
          },
          leftEye: {
            type: Type.ARRAY,
            description:
              '6 to 12 ordered points tracing the left eye feature along the real dark/light edges if present; otherwise empty array.',
            items: pointSchema,
          },
          rightEye: {
            type: Type.ARRAY,
            description:
              '6 to 12 ordered points tracing the right eye feature along the real dark/light edges if present; otherwise empty array.',
            items: pointSchema,
          },
          nose: {
            type: Type.ARRAY,
            description:
              '3 to 8 ordered points tracing the nose/beak/snout ridge if present; otherwise empty array.',
            items: pointSchema,
          },
          mouth: {
            type: Type.ARRAY,
            description:
              '4 to 12 ordered points tracing the mouth/seam line if present; otherwise empty array.',
            items: pointSchema,
          },
          brows: {
            type: Type.ARRAY,
            description: 'Eyebrow or brow-ridge curves if present.',
            items: {
              type: Type.OBJECT,
              properties: {
                points: {
                  type: Type.ARRAY,
                  items: pointSchema,
                },
              },
              required: ['points'],
            },
          },
          detailPaths: {
            type: Type.ARRAY,
            description:
              'Provide 6 to 15 fine inner contour and line paths tracing actual visible surface lines, cracks, shadow edges, creases, pupils/irises, eyelids, nostrils, whiskers, feathers, wing ribs, scales, ears, claws, or structural seams.',
            items: {
              type: Type.OBJECT,
              properties: {
                label: {
                  type: Type.STRING,
                  description: 'Brief label of the line/detail (e.g., "left pupil", "bark crevice", "wing ridge", "whisker line", "snout crease").',
                },
                closed: {
                  type: Type.BOOLEAN,
                  description: 'True if the detail forms a closed loop (pupil, spot, ear inner, nostril), false for an open line/crease/ridge.',
                },
                points: {
                  type: Type.ARRAY,
                  items: pointSchema,
                },
              },
              required: ['label', 'closed', 'points'],
            },
          },
        },
        required: [
          'category',
          'characterName',
          'expression',
          'objectParts',
          'caption',
          'boundingBox',
          'outerContour',
          'leftEye',
          'rightEye',
          'nose',
          'mouth',
          'detailPaths',
        ],
      },
    },
  },
  required: ['sceneSubject', 'patterns'],
};

const SYSTEM_INSTRUCTION = `You are Eye Spy, an expert perceptual vision and contour-tracing assistant specializing in pareidolia — spotting multiple hidden faces, animals, creatures, figures, and recognizable objects inside everyday textures, clouds, shadows, stains, rocks, tree bark, food, puddles, hardware, and architecture.

Multi-option & open-ended discovery rules:
- Always look deeply at the image's real lines, dark crevices, shadow edges, bright ridges, cracks, and silhouettes to find 3 to 6 DISTINCT pareidolia options!
- Open up multiple possibilities of what the photo could be:
  1. Scan different regions, scales, and orientations (whole silhouette, close-up corner, rotated reading, negative space).
  2. Even on the same primary shape, offer genuinely different creative readings (for example: option 1 could be an animal like "Wise Bark Owl", option 2 could be a face like "Grumpy Forest Troll", option 3 could be a figure like "Cloaked Ranger", option 4 could be an object like "Ancient Carved Mask" or another spotted shape nearby).
- Only report pareidolia illusions (where an inanimate surface, shadow, cloud, or object looks like something else it is NOT).

Strict contour & line tracing rules:
- Pay extreme attention to REAL visual contours and lines in the photograph. Follow every turn of a crack, shadow edge, foam rim, wood grain, fold, or reflection—never return lazy ellipses or loose bounding boxes.
- outerContour: 16 to 34 ordered clockwise points tightly hugging the exact outer edge, notches, ears, horns, beaks, limbs, or silhouette indentations.
- detailPaths: 6 to 15 fine interior contours & line traces following real lines inside the region (pupils/irises, eyelids, brow furrows, nostrils, lip seams, bark/stone cracks, shadow lines, fur/feather lines, wing ribs, hinges, handles).
- Normalize all points to 0–1000 image coordinates where (0, 0) is top-left and (1000, 1000) is bottom-right.`;

function parseDataUrl(dataUrl: string): { mimeType: string; base64Data: string } | null {
  const match = /^data:(image\/[a-zA-Z0-9.+-]+);base64,(.+)$/.exec(dataUrl);
  if (!match) {
    return null;
  }
  return { mimeType: match[1], base64Data: match[2] };
}

async function startServer(): Promise<void> {
  const app = express();
  app.use('/api', express.json({ limit: '25mb' }));

  app.post('/api/detect-pareidolia', async (req, res) => {
    try {
      const body = req.body as { imageDataUrl?: unknown } | undefined;
      if (!body || typeof body.imageDataUrl !== 'string') {
        res.status(400).json({ error: 'Missing imageDataUrl string in request body.' });
        return;
      }

      const parsed = parseDataUrl(body.imageDataUrl);
      if (!parsed) {
        res.status(400).json({ error: 'Invalid image data URL format. Please upload a valid JPEG, PNG, or WebP image.' });
        return;
      }

      const ai = getGeminiClient();
      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: {
          parts: [
            {
              inlineData: {
                mimeType: parsed.mimeType,
                data: parsed.base64Data,
              },
            },
            {
              text: 'Inspect every edge, crevice, shadow line, ridge, and silhouette in this photograph. Find 3 to 6 distinct pareidolia options of what this object or its textures could resemble (faces, animals, figures, and recognizable objects—including alternative creative interpretations of the main shape as well as secondary finds). Trace tight, edge-hugging outerContour and interior detailPaths lines in 0-1000 coordinates.',
            },
          ],
        },
        config: {
          systemInstruction: SYSTEM_INSTRUCTION,
          responseMimeType: 'application/json',
          responseSchema: pareidoliaResponseSchema,
          thinkingConfig: {
            thinkingLevel: ThinkingLevel.LOW,
          },
        },
      });

      const rawText = (response.text ?? '{}').trim();
      const result = JSON.parse(rawText);
      res.json(result);
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Failed to analyze image for pareidolia patterns.';
      console.error('Pareidolia detection error:', err);
      const statusCode =
        typeof (err as { status?: number })?.status === 'number'
          ? (err as { status: number }).status
          : 500;
      res.status(statusCode >= 400 && statusCode < 600 ? statusCode : 500).json({
        error: message,
      });
    }
  });

  // Never let unmatched /api routes or /api body-parser errors fall through to HTML
  const visualizationResponseSchema = {
    type: Type.OBJECT,
    properties: {
      title: {
        type: Type.STRING,
        description: 'Short catchy title for the generated artwork based on what the user described (2-5 words).',
      },
      caption: {
        type: Type.STRING,
        description: 'Playful 1-sentence caption describing how the photo forms what the user sees.',
      },
      backdropColor: {
        type: Type.STRING,
        description: 'Hex background color for the standalone illustrated artwork card (e.g. "#F4EFE6" or "#1B2430").',
      },
      layers: {
        type: Type.ARRAY,
        description:
          '24 to 42 rich layered illustration shapes ordered back-to-front in 0-1000 normalized image coordinates that illustrate what the user sees with shading, texture, fine anatomy, and highlights anchored directly to the photo.',
        items: {
          type: Type.OBJECT,
          properties: {
            label: { type: Type.STRING },
            closed: {
              type: Type.BOOLEAN,
              description: 'True for filled/closed regions (body, head, shading patches, eyes, irises, pupils, catchlights, wings, hat, shadows), false for open strokes (mouth curve, eyebrows, whiskers, fur lines, creases).',
            },
            fillColor: {
              type: Type.STRING,
              description: 'Valid 6-digit hex color like "#E76F51" or "none" for open strokes.',
            },
            fillOpacity: {
              type: Type.NUMBER,
              description: 'Opacity between 0.0 and 1.0 (use 0.45-0.85 for translucent overlays or 0.9-1.0 for crisp eyes/highlights).',
            },
            strokeColor: {
              type: Type.STRING,
              description: 'Valid 6-digit hex ink outline color like "#141416" or "none".',
            },
            strokeWidth: {
              type: Type.NUMBER,
              description: 'Stroke thickness from 1.2 to 7.',
            },
            points: {
              type: Type.ARRAY,
              items: pointSchema,
            },
          },
          required: ['label', 'closed', 'fillColor', 'fillOpacity', 'strokeColor', 'strokeWidth', 'points'],
        },
      },
    },
    required: ['title', 'caption', 'backdropColor', 'layers'],
  };

  app.post('/api/visualize-pareidolia', async (req, res) => {
    try {
      const body = req.body as
        | {
            imageDataUrl?: unknown;
            userDescription?: unknown;
            patternHint?: {
              category?: unknown;
              objectParts?: unknown;
              boundingBox?: unknown;
              outerContour?: unknown;
              detailPaths?: unknown;
            };
          }
        | undefined;
      if (!body || typeof body.imageDataUrl !== 'string') {
        res.status(400).json({ error: 'Missing imageDataUrl string in request body.' });
        return;
      }
      if (typeof body.userDescription !== 'string' || body.userDescription.trim().length < 2) {
        res.status(400).json({ error: 'Please type a short description of what you see in the image.' });
        return;
      }

      const parsed = parseDataUrl(body.imageDataUrl);
      if (!parsed) {
        res.status(400).json({ error: 'Invalid image data URL format.' });
        return;
      }

      const userPrompt = body.userDescription.trim().slice(0, 220);

      let contourGuidance = '';
      if (body.patternHint && typeof body.patternHint === 'object') {
        const hint = body.patternHint;
        const parts: string[] = [];
        if (typeof hint.category === 'string') {
          parts.push(`Category: ${hint.category}`);
        }
        if (typeof hint.objectParts === 'string') {
          parts.push(`Physical cues in photo: ${hint.objectParts}`);
        }
        if (hint.boundingBox && typeof hint.boundingBox === 'object') {
          parts.push(`Target region (0-1000): ${JSON.stringify(hint.boundingBox)}`);
        }
        if (Array.isArray(hint.outerContour) && hint.outerContour.length > 0) {
          const sampled = hint.outerContour.slice(0, 28);
          parts.push(`Anchor outer silhouette points: ${JSON.stringify(sampled)}`);
        }
        if (Array.isArray(hint.detailPaths) && hint.detailPaths.length > 0) {
          const sampledDetails = hint.detailPaths.slice(0, 8).map((d: { label?: string; points?: unknown[] }) => ({
            label: d?.label,
            points: Array.isArray(d?.points) ? d.points.slice(0, 8) : [],
          }));
          parts.push(`Anchor interior line landmarks: ${JSON.stringify(sampledDetails)}`);
        }
        if (parts.length > 0) {
          contourGuidance = `\n\nDetected Contour & Line Anchors (align your artwork tightly to these exact landmarks in 0-1000 coordinates):\n${parts.join('\n')}`;
        }
      }

      const ai = getGeminiClient();

      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: {
          parts: [
            {
              inlineData: {
                mimeType: parsed.mimeType,
                data: parsed.base64Data,
              },
            },
            {
              text: `The viewer spots this in the photograph: "${userPrompt}".${contourGuidance}

Create a COMPLETE, vivid, painterly, multi-layered illustration (26 to 42 layers) depicting "${userPrompt}" built directly out of the real contours, lines, shadows, and textures of this photo in 0-1000 normalized coordinates. This must look like a real illustrated creature, character, or object—NOT a bare outline!

Order layers strictly back-to-front:
1. Soft ambient ground/cast shadow underneath, followed by rich opaque/semi-opaque filled silhouette layers (body, head, wings, ears, limbs, clothing, hull, foliage) with bold harmonious color fills (fillOpacity 0.68–0.92).
2. Directional midtone color planes, contour-hugging shadow patches, and warm/cool rim highlights that sculpt 3D volume directly along the photo's real ridges and crevices.
3. Fine surface texture patterns (feathers, fur tufts, scales, bark grain, metallic rivets, wood rings, fabric creases) rendered with layered strokes and colored patches.
4. Signature expressive anatomy & character props matching "${userPrompt}" (multi-part eyes with eyelid crease + sclera + colored iris + dark pupil + bright white specular catchlight dot, expressive brows, nose/beak/snout highlights, mouth/lips/smile/teeth, whiskers, crown/hat/collar/horns/wings) with crisp ink linework.`,
            },
          ],
        },
        config: {
          systemInstruction:
            'You are a master editorial storybook & natural-history illustrator specializing in bringing pareidolia to life. Given a photograph, traced contour landmarks, and what the object looks like, generate 26–42 richly colored, shaded, textured vector illustration layers in 0-1000 coordinates so the scene transforms into a complete painted image of the subject anchored onto the photo.',
          responseMimeType: 'application/json',
          responseSchema: visualizationResponseSchema,
          thinkingConfig: {
            thinkingLevel: ThinkingLevel.LOW,
          },
        },
      });

      const rawText = (response.text ?? '{}').trim();
      const result = JSON.parse(rawText);
      res.json({
        userPrompt,
        ...result,
      });
    } catch (err: unknown) {
      const message =
        err instanceof Error ? err.message : 'Failed to generate illustration from image.';
      console.error('Pareidolia visualization error:', err);
      const statusCode =
        typeof (err as { status?: number })?.status === 'number'
          ? (err as { status: number }).status
          : 500;
      res.status(statusCode >= 400 && statusCode < 600 ? statusCode : 500).json({
        error: message,
      });
    }
  });

  app.use('/api', (_req: Request, res: Response) => {
    res.status(404).json({ error: 'API endpoint not found.' });
  });

  app.use('/api', (err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    const status =
      typeof (err as { status?: number })?.status === 'number'
        ? (err as { status: number }).status
        : 500;
    const message =
      err instanceof Error ? err.message : 'Unexpected server error while processing API request.';
    res.status(status >= 400 && status < 600 ? status : 500).json({ error: message });
  });

  const distPath = path.resolve(__dirname, 'dist');
  const isProd =
    process.env.NODE_ENV === 'production' ||
    (process.env.npm_lifecycle_event === 'start' && fs.existsSync(path.join(distPath, 'index.html')));

  if (isProd) {
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
    app.listen(PORT, '0.0.0.0', () => {
      console.log(`Eye Spy server listening on http://localhost:${PORT}`);
    });
  } else {
    let viteMiddleware: express.RequestHandler | null = null;
    const viteReadyPromise = import('vite')
      .then(({ createServer: createViteServer }) =>
        createViteServer({
          server: { middlewareMode: true },
          appType: 'spa',
        })
      )
      .then((vite) => {
        viteMiddleware = vite.middlewares;
      })
      .catch((err) => {
        console.warn('Vite dev middleware unavailable, falling back to static dist:', err);
        if (fs.existsSync(path.join(distPath, 'index.html'))) {
          const staticHandler = express.static(distPath);
          viteMiddleware = (req, res, next) => {
            staticHandler(req, res, () => {
              if (req.method === 'GET') {
                res.sendFile(path.join(distPath, 'index.html'));
              } else {
                next();
              }
            });
          };
        }
      });

    app.use(async (req, res, next) => {
      if (!viteMiddleware) {
        await viteReadyPromise;
      }
      if (viteMiddleware) {
        viteMiddleware(req, res, next);
      } else {
        next();
      }
    });

    app.listen(PORT, '0.0.0.0', () => {
      console.log(`Eye Spy server listening on http://localhost:${PORT}`);
    });
  }
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
