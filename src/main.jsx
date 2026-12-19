import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { HashRouter } from 'react-router-dom'
import App from './App.jsx'
import { sqlConfig } from './lib/net.js'
import '@fontsource-variable/archivo/wdth.css'
import '@fontsource-variable/jetbrains-mono'
import './styles/global.css'

// SQLite (WebAssembly) is only downloaded when a lab first needs a database
sqlConfig.load = () => import('./lib/sqlLoader.js').then((m) => m.default())

createRoot(document.getElementById('root')).render(
  <StrictMode>
    {/* HashRouter keeps deep links working on GitHub Pages without a server rewrite. */}
    <HashRouter>
      <App />
    </HashRouter>
  </StrictMode>
)
