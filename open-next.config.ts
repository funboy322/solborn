import { defineCloudflareConfig } from '@opennextjs/cloudflare'

// No incremental cache yet: pages with `revalidate` render on each request.
// Add the R2 incremental cache here if that ever costs too much CPU.
export default defineCloudflareConfig({})
