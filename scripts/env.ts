/** Import first in a script: loads .env, .env.local… the way Next.js does (variables already set win). */
import { loadEnvConfig } from '@next/env';
loadEnvConfig(process.cwd(), process.env.NODE_ENV !== 'production', { info() {}, error: console.error });
