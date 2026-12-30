import "dotenv/config";
import express from "express";
import { createServer as createViteServer } from "vite";
import path from "path";
import { fileURLToPath } from "url";

// Static imports of all API endpoints to bundle them into server.cjs cleanly
import sendPushHandler from './api/send-push.ts';
import ogHandler from './api/og.ts';
import reserveStockHandler from './api/reserve-stock.ts';
import cleanupReservationsHandler from './src/server/cartReservationCleanup.ts';
import finalizeOrderHandler from './api/finalize-order.ts';
import createOrderDraftHandler from './api/create-order-draft.ts';
import redeemLoyaltyRewardHandler from './api/redeem-loyalty-reward.ts';
import updateOrderHandler from './api/update-order.ts';
import syncUserHandler from './api/sync-user.ts';
import sitemapHandler from './api/sitemap.ts';
import chatHandler from './api/chat.ts';
import trackOrderHandler from './api/track-order.ts';
import adminHandler from './api/admin.ts';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

async function startServer() {
  const app = express();
  const PORT = 3000;

  app.use(express.json({ limit: '50mb' }));
  app.use(express.urlencoded({ limit: '50mb', extended: true }));

  // Debug middleware
  app.use((req, res, next) => {
    console.log(`[Express Incoming] ${req.method} ${req.url}`);
    next();
  });

  // Simulated Vercel API routes using static imports (bundled correctly)
  app.all('/api/send-push', async (req, res) => {
    try {
        await sendPushHandler(req as any, res as any);
    } catch (e: any) {
        res.status(500).json({ error: e.message });
    }
  });

  app.all('/api/update-stock-summary', async (req, res) => {
    res.status(410).json({ error: 'Endpoint antigo desativado.' });
  });

  app.all('/api/og', async (req, res) => {
    try {
        await ogHandler(req as any, res as any);
    } catch (e: any) {
        res.status(500).json({ error: e.message });
    }
  });

  app.all('/api/checkout', async (req, res) => {
    res.status(410).json({ error: 'Endpoint desativado. Atualize a página e tente novamente.' });
  });

  app.all('/api/reserve-stock', async (req, res) => {
    try {
        await reserveStockHandler(req as any, res as any);
    } catch (e: any) {
        res.status(500).json({ error: e.message });
    }
  });

  app.all('/api/finalize-order', async (req, res) => {
    try {
        await finalizeOrderHandler(req as any, res as any);
    } catch (e: any) {
        res.status(500).json({ error: e.message });
    }
  });

  app.all('/api/create-order-draft', async (req, res) => {
    try {
        await createOrderDraftHandler(req as any, res as any);
    } catch (e: any) {
        res.status(500).json({ error: e.message });
    }
  });

  app.all('/api/redeem-loyalty-reward', async (req, res) => {
    try {
        await redeemLoyaltyRewardHandler(req as any, res as any);
    } catch (e: any) {
        res.status(500).json({ error: e.message });
    }
  });

  app.all('/api/cleanup-reservations', async (req, res) => {
    await cleanupReservationsHandler(req as any, res as any);
  });

  app.all('/api/update-order', async (req, res) => {
    try {
        await updateOrderHandler(req as any, res as any);
    } catch (e: any) {
        res.status(500).json({ error: e.message });
    }
  });

  app.all('/api/sync-user', async (req, res) => {
    try {
        await syncUserHandler(req as any, res as any);
    } catch (e: any) {
        res.status(500).json({ error: e.message });
    }
  });

  app.all('/api/chat', async (req, res) => {
    try {
        await chatHandler(req as any, res as any);
    } catch (e: any) {
        res.status(500).json({ error: 'Erro interno no assistente.' });
    }
  });

  app.all('/api/track-order', async (req, res) => {
    try {
        await trackOrderHandler(req as any, res as any);
    } catch (e: any) {
        res.status(500).json({ error: e.message || 'Erro interno no rastreio.' });
    }
  });

  const handleAdminRequest = async (req: express.Request, res: express.Response) => {
    try {
        await adminHandler(req as any, res as any);
    } catch (e: any) {
        res.status(500).json({ error: e.message || 'Erro interno na administração.' });
    }
  };

  app.all('/api/admin', handleAdminRequest);
  app.all('/api/admin/:resource', handleAdminRequest);

  // Sitemap route
  app.get(['/sitemap.xml','/merchant-feed.xml','/merchant-regional-feed.xml'], async (req, res) => {
    try {
        await sitemapHandler({ ...req, query: req.path === '/merchant-regional-feed.xml' ? {feed:'merchant-regional'} : req.path === '/merchant-feed.xml' ? {feed:'merchant'} : {} } as any, res as any);
    } catch (e: any) {
        res.status(500).json({ error: e.message });
    }
  });

  app.get('/robots.txt', (req, res) => {
    res.setHeader('Content-Type', 'text/plain');
    res.sendFile(path.join(__dirname, 'public/robots.txt'));
  });

  // Replicate Vercel public SEO rewrites without mutating Express 5's query getter.
  app.get(["/product/:id", "/p/:id"], async (req, res) => {
    const query = { ...req.query, id: req.params.id, ...(req.path.startsWith('/p/') ? { canonical: '1' } : { legacy: '1' }) };
    await ogHandler({ query } as any, res as any);
  });

  app.get(["/filamentos-3d", "/filamentos/:slug", "/marcas/:slug", "/tv-boxes"], async (req,res) => {
    await ogHandler({query:{...req.query,collection:req.path.slice(1)}} as any,res as any);
  });

  app.get("/home", async (req, res) => {
    await ogHandler({ query: { ...req.query, id: 'home' } } as any, res as any);
  });

  // Vite middleware for development
  if (process.env.NODE_ENV !== "production") {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), 'dist');
    app.use(express.static(distPath, {
      setHeaders: (res, path) => {
        if (path.endsWith('.html')) {
          res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
        }
      }
    }));
    app.get('/admin', (_req, res) => res.sendFile(path.join(distPath, 'admin.html')));
    app.use((_req, res) => res.status(404).send('Página não encontrada.'));
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Server running on http://localhost:${PORT}`);
  });

  // Global error handler
  app.use((err: any, req: any, res: any, next: any) => {
    console.error("Global Express Error:", err);
    res.status(err.status || 500).json({ error: err.message || "Internal Server Error" });
  });
}

startServer();
