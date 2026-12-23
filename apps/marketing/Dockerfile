# Build from the repo root (needs the whole workspace):
#   docker build -f apps/marketing/Dockerfile -t rootmail-marketing .
# NEXT_PUBLIC_* are baked into the client bundle at build time, so they're build args.
FROM node:22-alpine AS build
RUN corepack enable && corepack prepare pnpm@11.1.2 --activate
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1

# Cache dependencies independently of source; never restore partial .next output.
COPY pnpm-lock.yaml pnpm-workspace.yaml ./
RUN pnpm fetch --frozen-lockfile

COPY . .
RUN pnpm install --offline --frozen-lockfile

ARG NEXT_PUBLIC_DASHBOARD_URL=https://app.rootmail.io
ENV NEXT_PUBLIC_DASHBOARD_URL=$NEXT_PUBLIC_DASHBOARD_URL
# Where "Start free" goes (apps/marketing/src/lib/links.ts). "true" keeps every CTA
# on /beta; set the repo variable NEXT_PUBLIC_BETA_CLOSED=false once the API runs
# with OPEN_TRY=true, so a codeless signup is accepted before the buttons point at it.
ARG NEXT_PUBLIC_BETA_CLOSED=true
ENV NEXT_PUBLIC_BETA_CLOSED=$NEXT_PUBLIC_BETA_CLOSED
# Open try-out (codeless signup while the beta is closed), for the first paint
# only; the API's /v1/beta/status replaces it as soon as it answers.
ARG NEXT_PUBLIC_OPEN_TRY=false
ENV NEXT_PUBLIC_OPEN_TRY=$NEXT_PUBLIC_OPEN_TRY
RUN pnpm --filter @rootmail/marketing build && mkdir -p apps/marketing/public

FROM node:22-alpine AS runtime
WORKDIR /app
ENV NODE_ENV=production PORT=3000 HOSTNAME=0.0.0.0 NEXT_TELEMETRY_DISABLED=1
COPY --from=build --chown=node:node /app/apps/marketing/.next/standalone ./
COPY --from=build --chown=node:node /app/apps/marketing/.next/static ./apps/marketing/.next/static
COPY --from=build --chown=node:node /app/apps/marketing/public ./apps/marketing/public
USER node
EXPOSE 3000
CMD ["node", "apps/marketing/server.js"]
