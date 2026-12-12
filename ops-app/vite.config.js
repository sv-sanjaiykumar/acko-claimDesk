import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// Ops app runs on port 3001 (required by the ClaimDesk architecture).
// API base URL is configured through VITE_API_BASE_URL (.env / .env.example).
export default defineConfig({
  plugins: [react()],
  server: {
    port: 3001,
  },
})
