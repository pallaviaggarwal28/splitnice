import type { NextConfig } from 'next';

const isDevelopment = process.env.NODE_ENV === 'development';

const nextConfig: NextConfig = {
  cacheComponents: true,

  // Forwards browser console output and errors to the terminal running `next dev`.
  // Anything logged just before a hard navigation is otherwise lost, because the
  // devtools console clears when the document unloads.
  experimental: {
    browserDebugInfoInTerminal: isDevelopment ? { showSourceLocation: true } : false,
  },
  // Emits a self-contained server bundle carrying only the subset of node_modules that
  // is actually imported, so the production container ships ~150MB rather than the ~1GB
  // a full install would drag in.
  output: 'standalone',

  rewrites: async () => {
    // Rewrites are serialised into .next/routes-manifest.json at BUILD time, so any
    // process.env value read here is frozen into the image and cannot vary per
    // environment. That is why /api is NOT routed by a rewrite: the backend URL has to
    // be resolved per request, which is what app/api/[...path]/route.ts does.
    //
    // NODE_ENV is safe to bake, because `next dev` and `next build` are inherently
    // different builds - it cannot drift the way a baked hostname can.
    if (!isDevelopment) {
      // Nothing in production: the backend has no public ingress, and its docs are
      // disabled there anyway (see backend/app/api.py).
      return [];
    }

    return [
      { source: '/docs', destination: 'http://127.0.0.1:8000/api/docs' },
      { source: '/redoc', destination: 'http://127.0.0.1:8000/api/redoc' },
      { source: '/openapi.json', destination: 'http://127.0.0.1:8000/api/openapi.json' },
    ];
  },
};

export default nextConfig;
