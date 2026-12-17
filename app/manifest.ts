import type { MetadataRoute } from 'next';

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'BioKnowledge',
    short_name: 'BioKnowledge',
    description: 'A connected workspace for scientific research, daily work and continuous learning.',
    start_url: '/',
    display: 'standalone',
    background_color: '#F7F8F5',
    theme_color: '#115E59',
    icons: [
      { src: '/icon-192.png', sizes: '192x192', type: 'image/png' },
      { src: '/icon-512.png', sizes: '512x512', type: 'image/png' },
    ],
  };
}
