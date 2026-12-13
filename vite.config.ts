import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  base: '/network_routing_scientific/', // Exemple: '/network-routing-story/'
});