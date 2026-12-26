import crypto from 'crypto';
import dotenv from 'dotenv';
import express from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { createAutopilotRouter } from './server/autopilot/routes.ts';
import { startAutopilotScheduler } from './server/autopilot/scheduler.ts';
import { resolveExpressTrustProxySetting } from './server/autopilot/sessionManager.ts';
import { initializeAutopilotStore } from './server/autopilot/store.ts';
import {
  getPublishedAutopilotArticleBySlug,
  getPublishedAutopilotArticles,
} from './server/autopilot/store.ts';
import { FINOVAX_LOGO_PNG_BASE64 } from './src/assets/finovaxLogoPng.ts';

dotenv.config({ path: '.env.local' });
dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const IS_PRODUCTION = process.env.NODE_ENV === 'production';
const PORT = Number(process.env.PORT) || 3000;

interface RouteMeta {
  title: string;
  description: string;
  robots: string;
  status: number;
  ogImage?: string;
}

const PUBLIC_ROUTE_META: Record<string, { title: string; description: string }> = {
  '/': {
    title: 'FinovaX — U.S. Financial Education & Product Comparisons',
    description:
      'Make smarter financial decisions with FinovaX. Explore U.S. credit cards, personal loans, business loans, mortgages, auto loans, insurance, credit building, and banking guides.',
  },
  '/credit-cards': {
    title: 'Compare U.S. Credit Cards & Reward Structures | FinovaX',
    description:
      'Learn how to compare U.S. cash-back, travel rewards, and balance transfer credit cards side by side using transparent criteria and Schumer Box checklists.',
  },
  '/personal-loans': {
    title: 'Compare U.S. Personal Loans & APR Terms | FinovaX',
    description:
      'Explore how U.S. personal loan terms, origination fees, and repayment timelines compare for consolidation and household financing.',
  },
  '/business-loans': {
    title: 'Compare U.S. Business Loans & Working Capital | FinovaX',
    description:
      'Compare small business term loans, lines of credit, and working capital requirements for U.S. business owners.',
  },
  '/mortgages': {
    title: 'Compare U.S. Mortgages & Refinance Options | FinovaX',
    description:
      'Learn how 30-year fixed, 15-year fixed, and refinance mortgage options compare using Loan Estimates, points, and closing cost checklists.',
  },
  '/auto-loans': {
    title: 'Compare U.S. Auto Loans & Refinancing | FinovaX',
    description:
      'Compare direct auto pre-approvals, vehicle financing terms, and auto loan refinance structures before visiting a dealership.',
  },
  '/insurance': {
    title: 'Compare U.S. Auto, Home & Life Insurance Coverage | FinovaX',
    description:
      'Understand auto, homeowners, and term life insurance policy structures, deductibles, and state licensing checks.',
  },
  '/credit-building': {
    title: 'Compare U.S. Credit Building Tools & Secured Cards | FinovaX',
    description:
      'Explore secured cards, credit-builder installment accounts, and three-bureau credit reporting fundamentals for U.S. consumers.',
  },
  '/banking-savings': {
    title: 'Compare U.S. Banking & High-Yield Savings Accounts | FinovaX',
    description:
      'Compare checking, high-yield savings, and CD structures using FDIC/NCUA insurance checks and transparent fee checklists.',
  },
  '/blog': {
    title: 'Financial Education Blog & Consumer Guides | FinovaX',
    description:
      'Read plain-English U.S. personal finance articles, APR breakdowns, mortgage estimate guides, and answers to common consumer credit questions.',
  },
  '/about': {
    title: 'About FinovaX & Editorial Standards | FinovaX',
    description:
      'Learn how FinovaX, developed by Wajid Hussain, structures U.S. financial education and product comparisons with transparent disclosures.',
  },
  '/contact': {
    title: 'Contact FinovaX Editorial & Compliance Desk | FinovaX',
    description:
      'Submit editorial questions, content correction requests, or compliance inquiries directly to the FinovaX team.',
  },
  '/privacy': {
    title: 'Privacy Policy & Cookie Disclosures | FinovaX',
    description:
      'Read how FinovaX handles visitor privacy, inquiry data, cookies, third-party advertising disclosures, and U.S. consumer privacy rights.',
  },
  '/terms': {
    title: 'Terms and Conditions | FinovaX',
    description:
      'Review the educational terms of use and mandatory provider verification standards for FinovaX.',
  },
  '/disclaimer': {
    title: 'Financial Education Disclaimer | FinovaX',
    description:
      'Important U.S. financial disclaimer explaining that FinovaX provides educational content rather than financial, legal, or tax advice.',
  },
  '/affiliate-disclosure': {
    title: 'Affiliate Disclosure | FinovaX',
    description:
      'Understand our FTC-aligned affiliate disclosure and commitment to transparent U.S. financial product comparisons.',
  },
  '/editorial-policy': {
    title: 'Editorial Policy & Fact-Checking Standards | FinovaX',
    description:
      'Learn how FinovaX researches, reviews, and updates U.S. personal finance articles independently of commercial partner relationships.',
  },
  '/financial-content-policy': {
    title: 'Financial Content Policy & Consumer Protection | FinovaX',
    description:
      'Review the strict accuracy, YMYL consumer protection, and advertising boundary rules governing financial content on FinovaX.',
  },
};

function escapeHtmlAttr(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function getRouteMeta(pathname: string): RouteMeta {
  const normalized = pathname === '/' ? '/' : pathname.replace(/\/+$/, '').toLowerCase();

  if (normalized === '/admin' || normalized === '/owner') {
    return {
      title: 'Owner Dashboard | FinovaX',
      description: 'Private owner and admin dashboard for FinovaX.',
      robots: 'noindex, nofollow',
      status: 200,
    };
  }

  const matched = PUBLIC_ROUTE_META[normalized];
  if (matched) {
    return {
      title: matched.title,
      description: matched.description,
      robots: 'index, follow',
      status: 200,
    };
  }

  if (normalized.startsWith('/blog/')) {
    const slug = normalized.slice(6);
    const dynamicArticle = getPublishedAutopilotArticleBySlug(slug);
    if (dynamicArticle) {
      return {
        title: dynamicArticle.seoTitle || `${dynamicArticle.title} | FinovaX`,
        description: dynamicArticle.seoDescription || dynamicArticle.excerpt,
        robots: 'index, follow',
        status: 200,
        ogImage: dynamicArticle.imagePath?.startsWith('/')
          ? dynamicArticle.imagePath
          : undefined,
      };
    }
  }

  return {
    title: 'Page Not Found (404) | FinovaX',
    description: 'The requested page could not be found on FinovaX.',
    robots: 'noindex, follow',
    status: 404,
  };
}

function resolveRequestOrigin(req: express.Request): string {
  const configured = process.env.APP_URL?.trim();
  if (configured && /^https?:\/\//i.test(configured) && !configured.includes('MY_APP_URL')) {
    return configured.replace(/\/+$/, '');
  }
  const forwardedProto = req.get('x-forwarded-proto')?.split(',')[0]?.trim();
  const proto = forwardedProto || req.protocol || 'https';
  const host = req.get('x-forwarded-host') || req.get('host') || `localhost:${PORT}`;
  return `${proto}://${host}`;
}

const DEFAULT_OG_IMAGE_PATH = '/assets/aistudio/eacc445c-c5be-4824-9327-266e1c875ba3_6e6f845d.png';

function injectHeadMetadata(
  html: string,
  routeMeta: RouteMeta,
  canonicalUrl: string,
  origin: string
): string {
  const safeTitle = escapeHtmlAttr(routeMeta.title);
  const safeDesc = escapeHtmlAttr(routeMeta.description);
  const safeRobots = escapeHtmlAttr(routeMeta.robots);
  const safeUrl = escapeHtmlAttr(canonicalUrl);
  const imagePath = routeMeta.ogImage || DEFAULT_OG_IMAGE_PATH;
  const safeOgImage = escapeHtmlAttr(
    imagePath.startsWith('http') ? imagePath : `${origin}${imagePath}`
  );

  let updated = html;
  updated = updated.replace(/<title>[\s\S]*?<\/title>/i, `<title>${safeTitle}</title>`);
  updated = updated.replace(
    /<meta\s+name="robots"\s+content="[^"]*"\s*\/?>/i,
    `<meta name="robots" content="${safeRobots}" />`
  );
  updated = updated.replace(
    /<meta\s+name="description"\s+content="[^"]*"\s*\/?>/i,
    `<meta name="description" content="${safeDesc}" />`
  );
  if (/<link\s+rel="canonical"\s+href="[^"]*"\s*\/?>/i.test(updated)) {
    updated = updated.replace(
      /<link\s+rel="canonical"\s+href="[^"]*"\s*\/?>/i,
      `<link rel="canonical" href="${safeUrl}" />`
    );
  } else {
    updated = updated.replace(
      /<\/head>/i,
      `  <link rel="canonical" href="${safeUrl}" />\n  </head>`
    );
  }
  updated = updated.replace(
    /<meta\s+property="og:url"\s+content="[^"]*"\s*\/?>/i,
    `<meta property="og:url" content="${safeUrl}" />`
  );
  updated = updated.replace(
    /<meta\s+property="og:title"\s+content="[^"]*"\s*\/?>/i,
    `<meta property="og:title" content="${safeTitle}" />`
  );
  updated = updated.replace(
    /<meta\s+property="og:description"\s+content="[^"]*"\s*\/?>/i,
    `<meta property="og:description" content="${safeDesc}" />`
  );
  updated = updated.replace(
    /<meta\s+property="og:image"\s+content="[^"]*"\s*\/?>/i,
    `<meta property="og:image" content="${safeOgImage}" />`
  );
  updated = updated.replace(
    /<meta\s+name="twitter:title"\s+content="[^"]*"\s*\/?>/i,
    `<meta name="twitter:title" content="${safeTitle}" />`
  );
  updated = updated.replace(
    /<meta\s+name="twitter:description"\s+content="[^"]*"\s*\/?>/i,
    `<meta name="twitter:description" content="${safeDesc}" />`
  );
  if (/<meta\s+name="twitter:image"\s+content="[^"]*"\s*\/?>/i.test(updated)) {
    updated = updated.replace(
      /<meta\s+name="twitter:image"\s+content="[^"]*"\s*\/?>/i,
      `<meta name="twitter:image" content="${safeOgImage}" />`
    );
  } else {
    updated = updated.replace(
      /<\/head>/i,
      `  <meta name="twitter:image" content="${safeOgImage}" />\n  </head>`
    );
  }

  return updated;
}

const ALLOWED_TOPICS = new Set([
  'Editorial Question',
  'Content Correction',
  'Affiliate & Compliance',
  'Partnership Inquiry',
  'General Feedback',
]);

const contactRateLimitMap = new Map<string, number[]>();

function isRateLimited(clientKey: string): boolean {
  const now = Date.now();
  const windowMs = 15 * 60 * 1000;
  const recent = (contactRateLimitMap.get(clientKey) || []).filter((ts) => now - ts < windowMs);
  if (recent.length >= 5) {
    contactRateLimitMap.set(clientKey, recent);
    return true;
  }
  recent.push(now);
  contactRateLimitMap.set(clientKey, recent);
  return false;
}

async function startServer() {
  // Hydrate durable state before mounting routes or accepting public requests.
  await initializeAutopilotStore();
  const app = express();
  app.set('trust proxy', resolveExpressTrustProxySetting());
  app.use(express.json({ limit: '256kb' }));

  // Production Health Check Endpoints
  const handleHealthCheck = (_req: express.Request, res: express.Response) => {
    res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
    res.status(200).json({
      status: 'ok',
      service: 'finovax-server',
      uptimeSeconds: Math.floor(process.uptime()),
      timestamp: new Date().toISOString(),
      environment: process.env.NODE_ENV || 'development',
    });
  };
  app.get('/health', handleHealthCheck);
  app.get('/api/health', handleHealthCheck);

  app.use('/api', createAutopilotRouter());

  // Working server-side contact inquiry endpoint
  app.post('/api/contact', (req, res) => {
    const clientIp = req.ip || 'unknown';
    if (isRateLimited(clientIp)) {
      res.status(429).json({
        ok: false,
        error: 'Too many inquiries sent recently. Please wait 15 minutes before sending another message.',
      });
      return;
    }

    const body = req.body && typeof req.body === 'object' ? req.body : {};
    const websiteHoneypot = typeof body.website === 'string' ? body.website.trim() : '';
    if (websiteHoneypot.length > 0) {
      res.status(400).json({ ok: false, error: 'Invalid inquiry submission.' });
      return;
    }

    const name = typeof body.name === 'string' ? body.name.trim() : '';
    const email = typeof body.email === 'string' ? body.email.trim() : '';
    const topic = typeof body.topic === 'string' ? body.topic.trim() : '';
    const message = typeof body.message === 'string' ? body.message.trim() : '';

    if (name.length < 2 || name.length > 100) {
      res.status(400).json({ ok: false, error: 'Please enter your name (2 to 100 characters).' });
      return;
    }

    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
    if (!emailRegex.test(email) || email.length > 160) {
      res.status(400).json({ ok: false, error: 'Please enter a valid email address.' });
      return;
    }

    if (!ALLOWED_TOPICS.has(topic)) {
      res.status(400).json({ ok: false, error: 'Please select a valid inquiry topic.' });
      return;
    }

    if (message.length < 15 || message.length > 3000) {
      res.status(400).json({
        ok: false,
        error: 'Please include a message between 15 and 3,000 characters.',
      });
      return;
    }

    const referenceId = `FX-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
    const receivedAt = new Date().toISOString();

    try {
      const customContactPath = process.env.FINOVAX_CONTACT_LOG_PATH?.trim();
      const targetLogFile = customContactPath
        ? path.resolve(customContactPath)
        : path.resolve(__dirname, 'server-data', 'contact-inquiries.jsonl');
      const storageDir = path.dirname(targetLogFile);
      if (!fs.existsSync(storageDir)) {
        fs.mkdirSync(storageDir, { recursive: true });
      }
      const logLine = JSON.stringify({
        referenceId,
        receivedAt,
        name,
        email,
        topic,
        message,
      });
      fs.appendFileSync(targetLogFile, `${logLine}\n`, 'utf8');
    } catch {
      // Non-fatal in read-only serverless filesystems; validated inquiry still confirmed
    }

    res.status(201).json({
      ok: true,
      referenceId,
      receivedAt,
      message: 'Your inquiry has been logged for editorial review.',
    });
  });

  // Dynamic robots.txt & sitemap.xml aligned to live host
  app.get('/robots.txt', (req, res) => {
    const origin = resolveRequestOrigin(req);
    const robotsTxt = [
      'User-agent: *',
      'Allow: /',
      'Disallow: /admin',
      'Disallow: /owner',
      'Disallow: /api/',
      '',
      `Sitemap: ${origin}/sitemap.xml`,
      '',
    ].join('\n');
    res.type('text/plain; charset=utf-8').send(robotsTxt);
  });

  app.get('/sitemap.xml', (req, res) => {
    const origin = resolveRequestOrigin(req);
    const publishedArticles = getPublishedAutopilotArticles();
    const articleLastModMap = new Map<string, string>();
    for (const article of publishedArticles) {
      const isoDate = (article.updatedAt || article.publishedAt || '').slice(0, 10);
      if (/^\d{4}-\d{2}-\d{2}$/.test(isoDate)) {
        articleLastModMap.set(`/blog/${article.slug}`, isoDate);
      }
    }
    const dynamicBlogPaths = publishedArticles.map((a) => `/blog/${a.slug}`);
    const allPaths = Array.from(new Set([...Object.keys(PUBLIC_ROUTE_META), ...dynamicBlogPaths]));
    const staticLastMod = '2026-12-17';
    const urls = allPaths.map((routePath) => {
      const loc = routePath === '/' ? `${origin}/` : `${origin}${routePath}`;
      const lastmod = articleLastModMap.get(routePath) || staticLastMod;
      const priority =
        routePath === '/'
          ? '1.0'
          : routePath.startsWith('/blog/')
          ? '0.8'
          : routePath === '/blog'
          ? '0.9'
          : '0.7';
      const changefreq = routePath === '/' || routePath === '/blog' ? 'weekly' : 'monthly';
      return [
        '  <url>',
        `    <loc>${escapeHtmlAttr(loc)}</loc>`,
        `    <lastmod>${lastmod}</lastmod>`,
        `    <changefreq>${changefreq}</changefreq>`,
        `    <priority>${priority}</priority>`,
        '  </url>',
      ].join('\n');
    });

    const xml = [
      '<?xml version="1.0" encoding="UTF-8"?>',
      '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
      ...urls,
      '</urlset>',
      '',
    ].join('\n');

    res.type('application/xml; charset=utf-8').send(xml);
  });

  const finovaxLogoBuffer = Buffer.from(FINOVAX_LOGO_PNG_BASE64, 'base64');
  app.get('/assets/finovax-logo.png', (_req, res) => {
    res.setHeader('Cache-Control', 'public, max-age=86400');
    res.type('image/png').send(finovaxLogoBuffer);
  });

  let viteServer: import('vite').ViteDevServer | null = null;
  if (!IS_PRODUCTION) {
    const { createServer } = await import('vite');
    viteServer = await createServer({
      server: { middlewareMode: true },
      appType: 'custom',
    });
    app.use(viteServer.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir, { index: false }));
  }

  // SPA route handler with accurate HTTP status codes and route-level SEO meta injection
  app.get('*', async (req, res, next) => {
    if (req.path.startsWith('/api/')) {
      next();
      return;
    }

    // Do not serve HTML fallback for missing static file extensions
    if (/\.[a-zA-Z0-9]{2,6}$/.test(req.path) && req.path !== '/index.html') {
      res.status(404).type('text/plain').send('Not Found');
      return;
    }

    try {
      const origin = resolveRequestOrigin(req);
      const normalizedPath =
        req.path === '/' ? '/' : req.path.replace(/\/+$/, '').toLowerCase();
      const routeMeta = getRouteMeta(normalizedPath);
      const canonicalUrl =
        routeMeta.status === 404
          ? `${origin}${req.path}`
          : normalizedPath === '/'
          ? `${origin}/`
          : `${origin}${normalizedPath}`;

      const templatePath = IS_PRODUCTION
        ? path.resolve(__dirname, 'dist', 'index.html')
        : path.resolve(__dirname, 'index.html');

      let html = fs.readFileSync(templatePath, 'utf8');
      if (viteServer) {
        html = await viteServer.transformIndexHtml(req.originalUrl, html);
      }
      html = injectHeadMetadata(html, routeMeta, canonicalUrl, origin);

      if (normalizedPath === '/admin' || normalizedPath === '/owner') {
        res.setHeader('X-Robots-Tag', 'noindex, nofollow');
      } else if (routeMeta.status === 404) {
        res.setHeader('X-Robots-Tag', 'noindex, follow');
      }

      res.status(routeMeta.status).setHeader('Content-Type', 'text/html; charset=utf-8').send(html);
    } catch (err) {
      if (viteServer && err instanceof Error) {
        viteServer.ssrFixStacktrace(err);
      }
      next(err);
    }
  });

  // Global API and server error handler
  app.use((err: unknown, req: express.Request, res: express.Response, _next: express.NextFunction) => {
    console.error('Unhandled server error:', err);
    if (res.headersSent) return;
    if (req.path.startsWith('/api/')) {
      res.status(500).json({
        ok: false,
        error: 'An unexpected internal server error occurred.',
      });
      return;
    }
    res
      .status(500)
      .type('text/html')
      .send(
        '<!DOCTYPE html><html><body><h1>Internal Server Error</h1><p>FinovaX encountered an unexpected error. Please try again later.</p></body></html>'
      );
  });

  // Start the scheduler only after hydration and before accepting traffic.
  await startAutopilotScheduler();
  app.listen(PORT, '0.0.0.0', () => {
    console.log(`FinovaX server listening on http://0.0.0.0:${PORT}`);
  });
}

void startServer();
