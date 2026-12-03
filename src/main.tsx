import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'
import AdminPage from './pages/AdminPage.tsx'
import UserPage from './pages/UserPage.tsx'

const path = window.location.pathname.replace(/\/+$/, '')

const screen = path === '/user' ? <UserPage /> : path === '/admin' ? <AdminPage /> : <App />

createRoot(document.getElementById('root')!).render(<StrictMode>{screen}</StrictMode>)
