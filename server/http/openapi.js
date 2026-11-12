import { WEBHOOK_EVENTS } from '../services/webhookService.js';
import { API_KEY_SCOPES } from '../repos/apiKeys.js';

const ok = description => ({ description, content: { 'application/json': { schema: { type: 'object' } } } });
const err = (status, description) => [
  String(status),
  { description, content: { 'application/json': { schema: { $ref: '#/components/schemas/Error' } } } }
];
const errors = (...statuses) => Object.fromEntries(statuses.map(([s, d]) => err(s, d)));
const body = schema => ({ required: true, content: { 'application/json': { schema } } });
const idParam = (name = 'id') => ({ name, in: 'path', required: true, schema: { type: 'string' } });

/** OpenAPI 3.1 description of the public API. Served at /api/v1/openapi.json. */
export function buildOpenApi(serverUrl = '/') {
  return {
    openapi: '3.1.0',
    info: {
      title: 'SuperShelf API',
      version: '1.2.0',
      description: [
        'Secure PDF hosting: upload documents, mint short-lived viewing tokens, capture leads, read analytics, and ask questions about a document.',
        '',
        '**Authentication.** Server-to-server calls send an organization API key in the `X-API-Key` header. Keys carry scopes (' +
          API_KEY_SCOPES.join(', ') +
          '). The dashboard uses a session cookie. Viewers use a signed viewing token (`?token=` or `X-Viewer-Token`) created with `POST /tokens/generate`.',
        '',
        '**Webhooks.** Subscribe to events (' +
          WEBHOOK_EVENTS.filter(e => e !== 'webhook.test').join(', ') +
          '). Each delivery is a JSON POST with `X-SuperShelf-Signature: t=<unix>,v1=<hex>`, where `v1` is the HMAC-SHA256 of `"<t>.<raw body>"` using the webhook secret. Reject deliveries whose timestamp is more than 5 minutes old.'
      ].join('\n')
    },
    servers: [{ url: serverUrl }],
    tags: [
      { name: 'Documents' },
      { name: 'Tokens' },
      { name: 'Viewer' },
      { name: 'Leads' },
      { name: 'Analytics' },
      { name: 'Organization' },
      { name: 'Webhooks' },
      { name: 'Billing' },
      { name: 'Auth' }
    ],
    components: {
      securitySchemes: {
        ApiKey: {
          type: 'apiKey',
          in: 'header',
          name: 'X-API-Key',
          description: 'Organization API key (`ss_live_...`).'
        },
        Session: {
          type: 'apiKey',
          in: 'cookie',
          name: 'ss_session',
          description: 'Dashboard session cookie, set by `POST /auth/login`.'
        },
        ViewerToken: {
          type: 'apiKey',
          in: 'header',
          name: 'X-Viewer-Token',
          description: 'Signed viewing token for one document.'
        }
      },
      schemas: {
        Error: {
          type: 'object',
          properties: {
            success: { const: false },
            error: { type: 'string' },
            code: { type: 'string' },
            requestId: { type: 'string' }
          }
        },
        Document: {
          type: 'object',
          properties: {
            id: { type: 'string' },
            title: { type: 'string' },
            numPages: { type: 'integer' },
            isPublic: { type: 'boolean' },
            status: { enum: ['processing', 'ready', 'failed'] },
            viewCount: { type: 'integer' },
            leadCount: { type: 'integer' },
            settings: { type: 'object' },
            createdAt: { type: 'string', format: 'date-time' }
          }
        },
        WebhookEvent: {
          type: 'object',
          properties: {
            id: { type: 'string' },
            event: { enum: WEBHOOK_EVENTS },
            createdAt: { type: 'string', format: 'date-time' },
            data: { type: 'object' }
          }
        }
      }
    },
    security: [{ ApiKey: [] }, { Session: [] }],
    paths: {
      '/api/v1/documents': {
        get: {
          tags: ['Documents'],
          summary: 'List documents',
          description: 'Requires the `documents:read` scope.',
          responses: {
            200: ok('Documents of the organization'),
            ...errors([401, 'Not authenticated'], [403, 'API key lacks the scope'])
          }
        },
        post: {
          tags: ['Documents'],
          summary: 'Upload a PDF (organization admins)',
          requestBody: {
            required: true,
            content: {
              'multipart/form-data': {
                schema: {
                  type: 'object',
                  required: ['file'],
                  properties: {
                    file: { type: 'string', format: 'binary' },
                    title: { type: 'string' },
                    isPublic: { type: 'boolean' }
                  }
                }
              }
            }
          },
          security: [{ Session: [] }],
          responses: {
            201: ok('Created. Text extraction and indexing continue in the background (`status: processing`).'),
            ...errors([400, 'Not a valid PDF'], [403, 'Admins only'])
          }
        }
      },
      '/api/v1/documents/{id}': {
        parameters: [idParam()],
        get: {
          tags: ['Documents'],
          summary: 'Get a document',
          description:
            'Members and API keys get full metadata. A viewer with a valid token for this document gets public fields only.',
          security: [{ ApiKey: [] }, { Session: [] }, { ViewerToken: [] }],
          responses: {
            200: ok('Document'),
            ...errors([401, 'Private document, no token'], [403, 'Invalid token or missing scope'], [404, 'Not found'])
          }
        },
        patch: {
          tags: ['Documents'],
          summary: 'Update title, visibility and settings (admins)',
          security: [{ Session: [] }],
          responses: { 200: ok('Updated'), ...errors([404, 'Not found']) }
        },
        delete: {
          tags: ['Documents'],
          summary: 'Delete a document and its file (admins)',
          security: [{ Session: [] }],
          responses: { 200: ok('Deleted'), ...errors([404, 'Not found']) }
        }
      },
      '/api/v1/documents/{id}/view': {
        parameters: [idParam(), { name: 'token', in: 'query', schema: { type: 'string' } }],
        get: {
          tags: ['Viewer'],
          summary: 'Stream the PDF to the viewer',
          security: [{ ViewerToken: [] }],
          responses: {
            200: { description: 'application/pdf' },
            ...errors([401, 'Token required'], [403, 'Invalid token'])
          }
        }
      },
      '/api/v1/tokens/generate': {
        post: {
          tags: ['Tokens'],
          summary: 'Create a viewing token',
          description:
            'Requires the `tokens:create` scope. Admins and API keys choose permissions freely; members get at most 1 hour and cannot exceed the document policy.',
          requestBody: body({
            type: 'object',
            required: ['documentId'],
            properties: {
              documentId: { type: 'string' },
              expiresInSeconds: { type: 'integer', minimum: 1, maximum: 2592000, default: 86400 },
              allowDownload: { type: 'boolean' },
              allowPrint: { type: 'boolean' },
              userEmail: { type: 'string' },
              watermarkText: { type: 'string' }
            }
          }),
          responses: {
            200: ok('`{ token, expiresAt, permissions }`'),
            ...errors(
              [400, 'Invalid input'],
              [401, 'Not authenticated'],
              [403, 'API key lacks the scope'],
              [404, 'Document not in your organization']
            )
          }
        }
      },
      '/api/v1/tokens/verify': {
        post: {
          tags: ['Tokens'],
          security: [],
          summary: 'Check a viewing token',
          requestBody: body({
            type: 'object',
            required: ['token'],
            properties: { token: { type: 'string' }, documentId: { type: 'string' } }
          }),
          responses: { 200: ok('Valid'), ...errors([403, 'Invalid or expired']) }
        }
      },
      '/api/v1/leads': {
        post: {
          tags: ['Leads'],
          security: [],
          summary: 'Submit a lead from the viewer gate (public, rate limited)',
          requestBody: body({
            type: 'object',
            required: ['documentId', 'email', 'consent'],
            properties: {
              documentId: { type: 'string' },
              email: { type: 'string' },
              consent: { type: 'boolean', enum: [true], description: 'The reader agreed to share their details' },
              name: { type: 'string' },
              company: { type: 'string' },
              role: { type: 'string' },
              page: { type: 'integer' }
            }
          }),
          responses: {
            201: ok('Created'),
            ...errors(
              [400, 'Invalid email, or consent not given'],
              [404, 'Document not found'],
              [429, 'Too many submissions']
            )
          }
        },
        get: {
          tags: ['Leads'],
          summary: 'List leads (admins)',
          security: [{ Session: [] }],
          parameters: [{ name: 'documentId', in: 'query', schema: { type: 'string' } }],
          responses: { 200: ok('Leads') }
        },
        delete: {
          tags: ['Leads'],
          summary: 'Erase everything one person submitted, by email (admins). For data-subject requests',
          security: [{ Session: [] }],
          parameters: [{ name: 'email', in: 'query', required: true, schema: { type: 'string' } }],
          responses: { 200: ok('`{ removed }`'), ...errors([400, 'Missing email']) }
        }
      },
      '/api/v1/leads/{id}': {
        delete: {
          tags: ['Leads'],
          summary: 'Erase one lead (admins)',
          security: [{ Session: [] }],
          parameters: [idParam()],
          responses: { 200: ok('Erased'), ...errors([404, 'Lead not found']) }
        }
      },
      '/api/v1/leads/export': {
        get: {
          tags: ['Leads'],
          summary: 'Export leads as CSV (admins)',
          security: [{ Session: [] }],
          responses: { 200: { description: 'text/csv' } }
        }
      },
      '/api/v1/analytics/event': {
        post: {
          tags: ['Analytics'],
          security: [],
          summary: 'Send viewer events (one, or up to 50 as `{ events: [...] }`)',
          requestBody: body({ type: 'object' }),
          responses: { 200: ok('`{ accepted }`'), ...errors([400, 'Invalid event'], [404, 'Unknown document']) }
        }
      },
      '/api/v1/analytics/summary': {
        get: {
          tags: ['Analytics'],
          summary: 'Organization overview (admins)',
          security: [{ Session: [] }],
          responses: { 200: ok('Summary') }
        }
      },
      '/api/v1/analytics/documents/{id}': {
        parameters: [idParam()],
        get: {
          tags: ['Analytics'],
          summary: 'Per-document engagement (admins)',
          security: [{ Session: [] }],
          responses: { 200: ok('Metrics'), ...errors([404, 'Not found']) }
        }
      },
      '/api/v1/apikeys': {
        get: {
          tags: ['Organization'],
          summary: 'List API keys (previews only; admins)',
          security: [{ Session: [] }],
          responses: { 200: ok('Keys') }
        },
        post: {
          tags: ['Organization'],
          summary: 'Create an API key (admins). The full key is returned once.',
          security: [{ Session: [] }],
          requestBody: body({
            type: 'object',
            properties: { name: { type: 'string' }, scopes: { type: 'array', items: { enum: API_KEY_SCOPES } } }
          }),
          responses: { 201: ok('Created') }
        }
      },
      '/api/v1/apikeys/audit': {
        get: {
          tags: ['Organization'],
          summary:
            'Access audit (admins): each key with its permissions, whether its client is connected, and request, refusal and connection counts',
          security: [{ Session: [] }],
          responses: { 200: ok('Summary and one row per key') }
        }
      },
      '/api/v1/apikeys/{id}/activity': {
        parameters: [idParam()],
        get: {
          tags: ['Organization'],
          summary: 'Where one key was used from (IP and software) and its recent requests (admins)',
          security: [{ Session: [] }],
          responses: { 200: ok('Sources and requests'), ...errors([404, 'Not found']) }
        }
      },
      '/api/v1/apikeys/{id}': {
        parameters: [idParam()],
        patch: {
          tags: ['Organization'],
          summary:
            'Rename a key or change its permissions (admins only; a key cannot change itself). Applies to the next request.',
          security: [{ Session: [] }],
          requestBody: body({
            type: 'object',
            properties: { name: { type: 'string' }, scopes: { type: 'array', items: { enum: API_KEY_SCOPES } } }
          }),
          responses: { 200: ok('Updated'), ...errors([400, 'Invalid change'], [404, 'Not found']) }
        },
        delete: {
          tags: ['Organization'],
          summary: 'Revoke an API key (admins)',
          security: [{ Session: [] }],
          responses: { 200: ok('Revoked') }
        }
      },
      '/api/v1/signing-secrets': {
        get: {
          tags: ['Organization'],
          summary: "Which secret signs the organization's viewing tokens (previews only; admins)",
          security: [{ Session: [] }],
          responses: { 200: ok('Mode (platform or organization) and the secrets') }
        },
        post: {
          tags: ['Organization'],
          summary:
            'Generate a signing secret (admins). It becomes the active one and the previous one is retired. The full secret is returned once.',
          security: [{ Session: [] }],
          responses: { 201: ok('Created') }
        }
      },
      '/api/v1/signing-secrets/{id}': {
        parameters: [idParam()],
        delete: {
          tags: ['Organization'],
          summary: 'Revoke a signing secret (admins). Tokens signed with it stop working at once.',
          security: [{ Session: [] }],
          responses: { 200: ok('Revoked'), ...errors([404, 'Not found']) }
        }
      },
      '/api/v1/org/members': {
        get: {
          tags: ['Organization'],
          summary: 'List members (admins)',
          security: [{ Session: [] }],
          responses: { 200: ok('Members') }
        },
        post: {
          tags: ['Organization'],
          summary: 'Add a member (admins)',
          security: [{ Session: [] }],
          requestBody: body({
            type: 'object',
            required: ['email'],
            properties: {
              email: { type: 'string' },
              name: { type: 'string' },
              role: { enum: ['admin', 'member'] },
              password: { type: 'string', minLength: 12 }
            }
          }),
          responses: { 201: ok('Added') }
        }
      },
      '/api/v1/org/members/{userId}': {
        parameters: [idParam('userId')],
        patch: {
          tags: ['Organization'],
          summary: 'Change a role (admins)',
          security: [{ Session: [] }],
          requestBody: body({
            type: 'object',
            required: ['role'],
            properties: { role: { enum: ['admin', 'member'] } }
          }),
          responses: { 200: ok('Updated') }
        },
        delete: {
          tags: ['Organization'],
          summary: 'Remove a member (admins)',
          security: [{ Session: [] }],
          responses: { 200: ok('Removed') }
        }
      },
      '/api/v1/audit': {
        get: {
          tags: ['Organization'],
          summary: 'Activity log, newest first (admins)',
          security: [{ Session: [] }],
          parameters: [
            { name: 'limit', in: 'query', schema: { type: 'integer' } },
            { name: 'before', in: 'query', schema: { type: 'integer' } }
          ],
          responses: { 200: ok('Entries, and `next` for the following page') }
        }
      },
      '/api/v1/org/export': {
        get: {
          tags: ['Organization'],
          summary:
            'Download all organization data as a ZIP: documents, leads, analytics, members, log (admins; 5 per hour)',
          security: [{ Session: [] }],
          responses: {
            200: { description: 'application/zip' },
            ...errors([401, 'Not signed in'], [429, 'Too many exports'])
          }
        }
      },
      '/api/v1/org/deletion': {
        post: {
          tags: ['Organization'],
          summary: 'Schedule erasure of the whole organization after a grace period, or immediately (admins)',
          security: [{ Session: [] }],
          requestBody: body({
            type: 'object',
            required: ['confirm'],
            properties: {
              confirm: { type: 'string', description: 'The exact organization name' },
              immediate: { type: 'boolean', description: 'Skip the grace period' }
            }
          }),
          responses: { 202: ok('Scheduled'), ...errors([400, 'Confirmation does not match']) }
        },
        delete: {
          tags: ['Organization'],
          summary: 'Cancel a scheduled deletion (admins)',
          security: [{ Session: [] }],
          responses: { 200: ok('Cancelled') }
        }
      },
      '/api/v1/billing': {
        get: {
          tags: ['Billing'],
          summary: 'Current plan, limits, usage and available plans (admins)',
          security: [{ Session: [] }],
          responses: { 200: ok('Billing state') }
        }
      },
      '/api/v1/billing/checkout': {
        post: {
          tags: ['Billing'],
          summary: 'Start a subscription (returns a payment page URL) or switch plan (admins)',
          security: [{ Session: [] }],
          requestBody: body({
            type: 'object',
            required: ['plan'],
            properties: { plan: { type: 'string', enum: ['starter', 'pro', 'business'] } }
          }),
          responses: {
            200: ok('`{ url }` or `{ changed: true }`'),
            ...errors([409, 'Already on this plan'], [503, 'Billing not enabled'])
          }
        }
      },
      '/api/v1/billing/portal': {
        post: {
          tags: ['Billing'],
          summary: 'Open the billing portal of the payment provider (Stripe) (admins)',
          security: [{ Session: [] }],
          responses: { 200: ok('`{ url }`'), ...errors([400, 'No portal for this provider']) }
        }
      },
      '/api/v1/billing/cancel': {
        post: {
          tags: ['Billing'],
          summary: 'Stop renewal at the end of the period (Razorpay) (admins)',
          security: [{ Session: [] }],
          responses: { 200: ok('Cancelled'), ...errors([400, 'Use the portal'], [409, 'No subscription']) }
        }
      },
      '/api/v1/webhooks': {
        get: {
          tags: ['Webhooks'],
          summary: 'List webhooks (admins)',
          security: [{ Session: [] }],
          responses: { 200: ok('Webhooks') }
        },
        post: {
          tags: ['Webhooks'],
          summary: 'Create a webhook (admins). The signing secret is returned once.',
          security: [{ Session: [] }],
          requestBody: body({
            type: 'object',
            required: ['url'],
            properties: {
              url: { type: 'string', format: 'uri' },
              events: { type: 'array', items: { enum: [...WEBHOOK_EVENTS.filter(e => e !== 'webhook.test'), '*'] } }
            }
          }),
          responses: {
            201: ok('Created'),
            ...errors([400, 'URL not allowed (must be https and public in production)'])
          }
        }
      },
      '/api/v1/webhooks/{id}': {
        parameters: [idParam()],
        patch: {
          tags: ['Webhooks'],
          summary: 'Update or disable (admins)',
          security: [{ Session: [] }],
          responses: { 200: ok('Updated') }
        },
        delete: {
          tags: ['Webhooks'],
          summary: 'Delete (admins)',
          security: [{ Session: [] }],
          responses: { 200: ok('Deleted') }
        }
      },
      '/api/v1/webhooks/{id}/test': {
        parameters: [idParam()],
        post: {
          tags: ['Webhooks'],
          summary: 'Send a test event (admins)',
          security: [{ Session: [] }],
          responses: { 202: ok('Queued') }
        }
      },
      '/api/v1/webhooks/{id}/deliveries': {
        parameters: [idParam()],
        get: {
          tags: ['Webhooks'],
          summary: 'Recent delivery attempts (admins)',
          security: [{ Session: [] }],
          responses: { 200: ok('Deliveries') }
        }
      },
      '/api/v1/auth/signup': {
        post: {
          tags: ['Auth'],
          security: [],
          summary: 'Create an organization and its first admin (when self-signup is enabled)',
          requestBody: body({
            type: 'object',
            required: ['name', 'email', 'password', 'organizationName', 'acceptTerms'],
            properties: {
              name: { type: 'string' },
              email: { type: 'string' },
              password: { type: 'string', minLength: 12 },
              organizationName: { type: 'string' },
              acceptTerms: { type: 'boolean', enum: [true] }
            }
          }),
          responses: {
            201: ok('Created and signed in'),
            ...errors(
              [400, 'Invalid input'],
              [403, 'Self-signup is disabled'],
              [409, 'Email already registered'],
              [429, 'Too many attempts']
            )
          }
        }
      },
      '/api/v1/auth/login': {
        post: {
          tags: ['Auth'],
          security: [],
          summary: 'Sign in; sets the session cookie',
          requestBody: body({
            type: 'object',
            required: ['email', 'password'],
            properties: { email: { type: 'string' }, password: { type: 'string' }, rememberMe: { type: 'boolean' } }
          }),
          responses: { 200: ok('Signed in'), ...errors([401, 'Invalid email or password'], [429, 'Too many attempts']) }
        }
      },
      '/api/health': {
        get: {
          tags: ['Auth'],
          security: [],
          summary: 'Health check (database and storage)',
          responses: { 200: ok('Healthy'), 503: ok('Degraded') }
        }
      }
    }
  };
}
