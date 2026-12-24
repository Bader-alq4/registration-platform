// app.js – express app configuration with conditional CORS, enhanced security headers, Morgan, and Sentry

// require('dotenv').config();                // 1) Load .env


const express      = require('express');
const morgan       = require('morgan');
const cors         = require('cors');
const helmet       = require('helmet');
const cookieParser = require('cookie-parser');
const { rateLimit }= require('express-rate-limit');

const Sentry = require('@sentry/node');
const Tracing = require('@sentry/tracing');

const paymentController = require('./controllers/paymentController');
const { protect } = require('./middlewares/authMiddleware'); // use your real path

const authRoutes    = require('./routes/authRoutes');
const seasonRoutes  = require('./routes/seasonRoutes');
const tryoutRoutes  = require('./routes/tryoutRoutes');
const adminRoutes   = require('./routes/adminRoutes');
const adminSeasonRoutes = require('./routes/adminSeasonRoutes');

const app = express();
app.disable('x-powered-by'); // hide Express fingerprint
app.set('trust proxy', 1); // trust the first proxy hop

/*──────────────────── Sentry ───────────────────*/
// Initialize Sentry *after* app exists so that Express integration can bind to it
Sentry.init({
  dsn: process.env.SENTRY_DSN,
  environment: process.env.NODE_ENV,
  integrations: [
    // Enables HTTP calls tracing
    new Sentry.Integrations.Http({ tracing: true }),
    // Enables Express.js middleware tracing
    new Tracing.Integrations.Express({ app }),
  ],
  tracesSampleRate: 1.0, // adjust in prod if needed
});

// Request handler must come before all other middleware
app.use(Sentry.Handlers.requestHandler());
// Tracing handler creates a transaction for each incoming request
app.use(Sentry.Handlers.tracingHandler());

/*──────────────────── Logging ───────────────────*/
app.use(
  process.env.NODE_ENV === 'production'
    ? morgan('combined')
    : morgan('dev')
);

/*──────────────────── Core Middleware ───────────────────*/

// 1) Cookie parser
app.use(cookieParser());

// 2) CORS: strict in prod, relaxed in dev
if (process.env.NODE_ENV === 'production') {
  const allowedOrigins = [process.env.FRONTEND_URL];

  if (process.env.ADDITIONAL_ORIGINS) {
    allowedOrigins.push(...process.env.ADDITIONAL_ORIGINS.split(','));
  }

  const vercelRegex = new RegExp(process.env.VERCEL_ALLOWED_REGEX || '^$');
  app.use(cors({
    origin: (origin, cb) => {
      if (!origin) return cb(null, true);

      // ✅ Allow known frontend origins
      if (allowedOrigins.includes(origin)) return cb(null, true);

      // allow only previews that match YOUR project pattern
      if (vercelRegex.test(origin)) return cb(null, true);
      
      // ❌ Block everything else
      return cb(new Error(`CORS policy violation: ${origin}`));
    },
    credentials: true,
    methods: ['GET','POST','PUT','DELETE','PATCH','OPTIONS'],
    allowedHeaders: ['Content-Type','Authorization', 'X-Dev-Key'],
  }));
}else {
  app.use(cors({
    origin:      process.env.FRONTEND_URL || 'http://localhost:5173',
    methods:     ['GET','POST','PUT','DELETE','PATCH','OPTIONS'],
    credentials: true,
  }));
}

// 3) Helmet base (disable default CSP so we can set our own)
app.use(helmet({ contentSecurityPolicy: false }));

/*──────────────────── Security Headers ───────────────────*/
app.use(helmet.contentSecurityPolicy({
  directives: {
    defaultSrc: ["'self'"],
    scriptSrc:  ["'self'"],
    styleSrc:   ["'self'", 'https:'],
    imgSrc:     ["'self'", 'data:'],
    connectSrc: ["'self'", process.env.FRONTEND_URL || 'http://localhost:5173'],
    fontSrc:    ["'self'", 'https:'],
    objectSrc:  ["'none'"],
    upgradeInsecureRequests: [],
  },
}));
app.use(helmet.frameguard({ action: 'deny' }));
app.use(helmet.noSniff());
app.use(helmet.referrerPolicy({ policy: 'no-referrer' }));
if (process.env.NODE_ENV === 'production') {
  app.use(helmet.hsts({
    maxAge:           31536000,
    includeSubDomains:true,
    preload:          true,
  }));
}

/*──────────────────── Stripe Webhook ────────────────────*/ // Commented out teh paymentRoutes stuff and kept this.
app.post(
  '/api/payments/webhook',
  express.raw({ type: 'application/json' }),
  paymentController.handleStripeWebhook
);

/*──────────────────── Body Parsers ──────────────────────*/
app.use(express.json({ limit: '10kb' }));
app.use(express.urlencoded({ extended: true, limit: '10kb' }));


/*──────────────────── Rate Limiting ────────────────────*/
const apiLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max:      100,
    message:  'Too many requests from this IP. Please try again later.',
  });
  app.use((req, res, next) => {
    // never rate-limit Stripe webhooks
    if (req.originalUrl.startsWith('/api/payments/webhook')) return next()
    return apiLimiter(req, res, next);
  });
  
// Rate limit password attemtps to 5
app.use('/api/auth/login', rateLimit({
  windowMs: 15 * 60 * 1000,      // 15 minutes
  max: 5,                        // 5 failed attempts
  skipSuccessfulRequests: true,  // only count 4xx/5xx responses
  standardHeaders: true,
  legacyHeaders: false,
  message: { message: 'Too many failed login attempts. Try again in 15 minutes.' },
  keyGenerator: (req) => {
    const email = (req.body?.email || '').toLowerCase();
    return `${req.ip}:${email}`; // per IP + email
  },
}));

app.use('/api/auth/resend-verification', rateLimit({
  windowMs: 60*60*1000, max: 5,
  message: { message: 'Too many verification emails. Try again in an hour.' },
  }));
  
app.use('/api/auth/refresh-token', rateLimit({
  windowMs:      60 * 1000,
  max:           10,
  standardHeaders: true,
  legacyHeaders:   false,
  message:       { message: 'Too many token refresh attempts. Please try again in a minute.' },
}));
app.use('/api/auth/register', rateLimit({
  windowMs: 60 * 60 * 1000,
  max:      5,
  message:  { message: 'Too many registrations. Please try again in an hour.' },
}));
app.use('/api/auth/forgot-password', rateLimit({
  windowMs: 60 * 60 * 1000,
  max:      5,
  message:  { message: 'Too many password reset requests. Please try again in an hour.' },
}));


/*──────────────────── Healthcheck & Routes ──────────────*/
app.get('/', (req, res) => res.send('Registration Platform API is running...'));
app.get('/api/health', (req, res) => {
  res.status(200).json({ status: 'ok' });
});

app.get('/api/payments/confirm', protect, paymentController.confirmCheckout);

// Mounting admin season router
app.use('/api/admin/seasons', adminSeasonRoutes);

app.use('/api/auth',     authRoutes); // That line tells Express: “take everything inside authRoutes and prefix it with /api/auth
app.use('/api/seasons',  seasonRoutes); // That line tells Express: “take everything inside seasonRoutes and prefix it with /api/seasons
app.use('/api/tryouts',  tryoutRoutes); // That line tells Express: “take everything inside tryoutRoutes and prefix it with /api/tryouts
app.use('/api/admin',    adminRoutes); // That line tells Express: “take everything inside adminRoutes and prefix it with /api/admin

/*──────────────────── 404 & Error Handling ──────────────*/
// 404 catch-all
app.use((req, res) => {
  res.status(404).json({ message: 'Route not found.' });
});

// Sentry error handler (must be before your custom error handler)
app.use(Sentry.Handlers.errorHandler());

// Global error handler
app.use((err, req, res, next) => {
  console.error(err.stack);
  res.status(err.status || 500).json({
    message:
      process.env.NODE_ENV === 'production'
        ? 'Internal Server Error'
        : err.message,
  });
});

module.exports = app;