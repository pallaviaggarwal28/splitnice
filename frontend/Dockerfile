# Multi-stage build. The final image carries only the standalone server bundle and a
# Node runtime - no pnpm store, no dev dependencies, no source, no build cache.

FROM node:24-alpine AS base
ENV PNPM_HOME=/pnpm
ENV PATH="$PNPM_HOME:$PATH"
RUN corepack enable


# --- Dependencies -------------------------------------------------------------
# Separated from the build so that a source-only change reuses this layer instead of
# reinstalling every package. --frozen-lockfile makes the build fail rather than
# silently resolving different versions if the lockfile is out of step.

FROM base AS deps
WORKDIR /frontend
COPY package.json pnpm-lock.yaml ./
RUN --mount=type=cache,id=pnpm,target=/pnpm/store \
    pnpm install --frozen-lockfile


# --- Build --------------------------------------------------------------------

FROM base AS builder
WORKDIR /frontend
COPY --from=deps /frontend/node_modules ./node_modules
COPY . .

# Next inlines NEXT_PUBLIC_* values and bakes rewrites into the build output, so the
# build must run as production. Everything else this app needs - the backend URL, the
# auth secret - is read per request at runtime and is deliberately absent here.
ENV NODE_ENV=production
ENV NEXT_TELEMETRY_DISABLED=1

RUN pnpm build


# --- Runtime ------------------------------------------------------------------

FROM node:24-alpine AS runtime
WORKDIR /frontend

ENV NODE_ENV=production
ENV NEXT_TELEMETRY_DISABLED=1
ENV PORT=3000
ENV HOSTNAME=0.0.0.0

# --system is Alpine's spelling of a passwordless service account; the backend image
# is Debian-based and expresses the same intent as --disabled-password. Same uid and
# name in both, so file ownership reads identically across the two containers.
RUN addgroup --system --gid 5678 appuser \
    && adduser --system --uid 5678 --ingroup appuser appuser

# `standalone` contains a minimal server.js plus only the traced subset of
# node_modules. Static assets are not included in it and must be copied alongside:
# .next/static carries the hashed JS/CSS bundles. There is no public/ directory in
# this project; add a COPY for it here if one is ever introduced.
COPY --from=builder --chown=appuser:appuser /frontend/.next/standalone ./
COPY --from=builder --chown=appuser:appuser /frontend/.next/static ./.next/static

USER appuser
EXPOSE 3000

# Readiness is declared in the Quadlet unit (HealthCmd + Notify=healthy) rather than
# here: Podman builds OCI-format images, which silently discard a Dockerfile
# HEALTHCHECK, and systemd needs the check anyway to gate dependent units.
CMD ["node", "server.js"]
