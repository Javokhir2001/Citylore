import type { NextConfig } from 'next';
import { staticSecurityHeaders } from './src/server/security-policy.ts';

const config: NextConfig = {
  poweredByHeader: false,
  async headers() {
    return [{ source: '/:path*', headers: staticSecurityHeaders }];
  },
};

export default config;
