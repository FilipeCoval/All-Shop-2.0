import React from 'react';
import { createRoot } from 'react-dom/client';
import { LoyaltyPreview } from './src/features/loyalty-preview/LoyaltyPreview';

// Standalone entry: deliberately does not import the shop, Firebase or any API.
createRoot(document.getElementById('root')!).render(<React.StrictMode><LoyaltyPreview/></React.StrictMode>);
