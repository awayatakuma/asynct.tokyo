import { defineConfig } from 'astro/config'

export default defineConfig({
  site: 'https://asynct.tokyo',
  build: {
    inlineStylesheets: 'always',
  },
})
