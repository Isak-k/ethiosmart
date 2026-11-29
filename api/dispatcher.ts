/**
 * Vercel Serverless Function Dispatcher
 *
 * Consolidates 22 API routes into a single Vercel Serverless Function to stay
 * within the Hobby plan's 12-function limit.
 *
 * Route registry maps request paths to handler modules. The dispatcher:
 * 1. Extracts route from request URL
 * 2. Looks up handler in explicit registry
 * 3. Calls handler with Vercel req/res objects
 * 4. Preserves response type (binary, JSON, streaming, etc.)
 *
 * No dynamic filesystem imports—route registry is explicit and bundler-safe.
 */

// Vercel serverless function dispatcher
// req/res types are native Node.js http types when running on Vercel

// Import all route handlers
import generateBatchHandler from '../src/server/api-routes/ai/generate-batch.js';
import providerStatusHandler from '../src/server/api-routes/ai/provider-status.js';
import chatbotAskHandler from '../src/server/api-routes/chatbot/ask.js';
import createStudentExamAttemptHandler from '../src/server/api-routes/content-access/createStudentExamAttempt.js';
import getStudentBookHandler from '../src/server/api-routes/content-access/getStudentBook.js';
import getStudentBookCatalogHandler from '../src/server/api-routes/content-access/getStudentBookCatalog.js';
import getStudentExamQuestionsHandler from '../src/server/api-routes/content-access/getStudentExamQuestions.js';
import submitStudentExamAttemptHandler from '../src/server/api-routes/content-access/submitStudentExamAttempt.js';
import downloadHandler from '../src/server/api-routes/drive/download.js';
import extractContentHandler from '../src/server/api-routes/drive/extract-content.js';
import validateHandler from '../src/server/api-routes/drive/validate.js';
import createReceiptUploadSignatureHandler from '../src/server/api-routes/payments/createReceiptUploadSignature.js';
import getMyPaymentHandler from '../src/server/api-routes/payments/getMyPayment.js';
import getPaymentAdminDataHandler from '../src/server/api-routes/payments/getPaymentAdminData.js';
import getPaymentSettingsHandler from '../src/server/api-routes/payments/getPaymentSettings.js';
import grantLifetimePaymentAccessHandler from '../src/server/api-routes/payments/grantLifetimePaymentAccess.js';
import quotePaymentDiscountHandler from '../src/server/api-routes/payments/quotePaymentDiscount.js';
import receiptDevHandler from '../src/server/api-routes/payments/receiptDev.js';
import reviewPaymentHandler from '../src/server/api-routes/payments/reviewPayment.js';
import savePaymentSettingsHandler from '../src/server/api-routes/payments/savePaymentSettings.js';
import submitPaymentHandler from '../src/server/api-routes/payments/submitPayment.js';
import uploadReceiptDevHandler from '../src/server/api-routes/payments/uploadReceiptDev.js';

/**
 * Explicit route registry (not dynamically generated)
 *
 * Maps normalized route paths to handler functions.
 * Normalized path format: `category/endpoint` (lowercase, no leading/trailing slashes)
 *
 * Example:
 *   Request: GET /api/ai/provider-status
 *   Normalized: ai/provider-status
 *   Handler: providerStatusHandler
 *
 * This registry is:
 * - ✅ Vercel bundler-safe (explicit imports, no dynamic fs access)
 * - ✅ Type-safe (direct imports, not function(require) lookups)
 * - ✅ Auditable (all 22 routes listed here)
 * - ✅ Secure (no path traversal risk)
 */
const routeRegistry: Record<string, (req: any, res: any) => any> = {
  // AI endpoints
  'ai/generate-batch': generateBatchHandler,
  'ai/provider-status': providerStatusHandler,

  // Chatbot
  'chatbot/ask': chatbotAskHandler,

  // Content-access (5 exam/book endpoints)
  'content-access/createstudentexamattempt': createStudentExamAttemptHandler,
  'content-access/getstudentbook': getStudentBookHandler,
  'content-access/getstudentbookcatalog': getStudentBookCatalogHandler,
  'content-access/getstudentexamquestions': getStudentExamQuestionsHandler,
  'content-access/submitstudentexamattempt': submitStudentExamAttemptHandler,

  // Drive (file download, extraction, validation)
  'drive/download': downloadHandler,
  'drive/extract-content': extractContentHandler,
  'drive/validate': validateHandler,

  // Payments (11 endpoints including local dev)
  'payments/createreceiptuploadsignature': createReceiptUploadSignatureHandler,
  'payments/getmypayment': getMyPaymentHandler,
  'payments/getpaymentadmindata': getPaymentAdminDataHandler,
  'payments/getpaymentsettings': getPaymentSettingsHandler,
  'payments/grantlifetimepaymentaccess': grantLifetimePaymentAccessHandler,
  'payments/quotepaymentdiscount': quotePaymentDiscountHandler,
  'payments/receiptdev': receiptDevHandler,
  'payments/reviewpayment': reviewPaymentHandler,
  'payments/savepaymentsettings': savePaymentSettingsHandler,
  'payments/submitpayment': submitPaymentHandler,
  'payments/uploadreceiptdev': uploadReceiptDevHandler,
};

/**
 * Normalize route path for case-insensitive lookup
 *
 * Input can come from:
 * 1. req.url with query string (from Vercel rewrite): `/api/dispatcher?path=payments/getPaymentSettings`
 * 2. req.url with path (direct request): `/api/dispatcher/payments/getPaymentSettings`
 * 3. req.query.path (parsed query string): `payments/getPaymentSettings`
 *
 * Output: payments/getpaymentssettings (lowercase, normalized)
 */
function normalizeRoutePath(urlOrPath: string, queryPath?: string): string {
  // If we have an explicit query path parameter, use that
  if (queryPath) {
    return queryPath.toLowerCase().replace(/_/g, '');
  }

  // Otherwise parse from URL
  return urlOrPath
    .replace(/^\/api\/dispatcher\/?/, '') // Strip /api/dispatcher/ prefix
    .replace(/^\/api\//, '') // Strip /api/ prefix
    .replace(/^\//, '') // Strip any leading slash
    .split('?')[0] // Remove query string
    .replace(/\/$/, '') // Strip trailing slash
    .toLowerCase() // Normalize to lowercase
    .replace(/_/g, ''); // Remove underscores (camelCase → lowercase)
}

/**
 * Main Vercel Serverless Function dispatcher
 *
 * Receives request, routes to handler, preserves response type.
 */
export default async function dispatcher(
  req: any,
  res: any
): Promise<void> {
  try {
    // Extract route from URL path BEFORE anything else
    // Vercel rewrites /api/payments/X to /api/dispatcher/payments/X
    // So req.url will be /api/dispatcher/payments/X or just /api/dispatcher with query string
    const rawUrl = req.url || '/';
    const queryPath = req.query?.path || req.query?.route;
    
    console.log('[Dispatcher] Raw request:', {
      url: rawUrl,
      method: req.method,
      query: req.query,
      queryPath,
    });

    // Set CORS headers
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');

    // Handle preflight requests
    if (req.method === 'OPTIONS') {
      res.status(200).end();
      return;
    }

    const normalized = normalizeRoutePath(rawUrl, queryPath);

    console.log('[Dispatcher] Routing:', {
      url: rawUrl,
      normalized,
      queryPath,
      method: req.method,
      timestamp: new Date().toISOString(),
    });

    // Look up handler in registry
    const handler = routeRegistry[normalized];

    if (!handler) {
      console.warn('[Dispatcher] Route not found', {
        url: rawUrl,
        normalized,
        availableRoutes: Object.keys(routeRegistry).slice(0, 5),
      });
      res.status(404).json({
        error: 'API endpoint not found',
        code: 'not-found',
        path: rawUrl,
        normalized,
      });
      return;
    }

    // Call the handler with Vercel req/res objects
    // Handler is responsible for:
    // - Setting status codes
    // - Setting response headers (including Content-Type, Content-Length, etc.)
    // - Calling res.end(), res.json(), res.send(), or piping a stream
    // - Handling its own errors
    await handler(req, res);
  } catch (err: any) {
    console.error('[Dispatcher Error]', {
      url: req.url,
      method: req.method,
      message: err?.message || err,
      stack: err?.stack,
    });

    // Only send error response if headers not already sent
    if (!res.headersSent) {
      res.status(500).json({
        error: 'Internal server error',
        code: 'internal',
        message: process.env.NODE_ENV !== 'production' ? err?.message : undefined,
      });
    }
  }
}

