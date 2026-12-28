import * as Sentry from "@sentry/nextjs";

// Optional server error reporting. No session replay or tracing.
if (process.env.SENTRY_DSN) {
  Sentry.init({
    dsn: process.env.SENTRY_DSN,
    tracesSampleRate: 0,
    beforeSend(event) {
      delete event.user;
      delete event.request;
      delete event.breadcrumbs;
      delete event.extra;
      return event;
    },
  });
}
