import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import './index.css'
import App from './App.tsx'

// Prerendered pages ship their structured data in the HTML for crawlers that
// don't run JavaScript. The pages add the same data again once they mount, so
// drop the static copy to avoid duplicate BlogPosting/FAQPage entries.
document.querySelectorAll('script[data-prerender]').forEach(n => n.remove());

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <BrowserRouter basename={import.meta.env.BASE_URL}>
      <App />
    </BrowserRouter>
  </StrictMode>,
)
