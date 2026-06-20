import React from 'react'
import { createRoot } from 'react-dom/client'
import App from './App.jsx'
import QCDocumentPage from './components/QCDocumentPage.jsx'
import './styles.css'

// minimal hash router: #/qc opens the standalone auditable document view.
const isQC = window.location.hash.startsWith('#/qc')

createRoot(document.getElementById('root')).render(
  <React.StrictMode>{isQC ? <QCDocumentPage /> : <App />}</React.StrictMode>
)
