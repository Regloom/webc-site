import adapter from '@sveltejs/adapter-node';
import { sveltekit } from '@sveltejs/kit/vite';
import { defineConfig, loadEnv } from 'vite';

export default defineConfig(({ mode }) => {
  // Populate process.env from .env during local dev so server modules read process.env uniformly
  if (mode === 'development') {
    const env = loadEnv(mode, process.cwd(), '');
    for (const [key, value] of Object.entries(env)) {
      if (!(key in process.env)) process.env[key] = value;
    }
  }

  return {
    plugins: [sveltekit({ adapter: adapter() })]
  };
});
