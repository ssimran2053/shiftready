import type { NextConfig } from 'next';

// Ticket E6: lib/huddle.ts reads the mock policy files and the cue mapping from content/policies at run
// time (process.cwd()). Name the folder here so every server bundle that can read a huddle ships them.
const config: NextConfig = {
  reactStrictMode: true,
  outputFileTracingIncludes: {
    '/educator': ['./content/policies/**/*'],
    '/educator/alerts/[id]': ['./content/policies/**/*'],
    '/learn': ['./content/policies/**/*'],
    '/api/educator/huddle-generate': ['./content/policies/**/*'],
    '/api/educator/huddles/[id]': ['./content/policies/**/*'],
    '/api/educator/huddles/[id]/approve': ['./content/policies/**/*'],
    '/api/educator/huddles/[id]/revise': ['./content/policies/**/*'],
  },
};
export default config;
