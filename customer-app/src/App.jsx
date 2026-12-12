// Customer app root component: router + layout + toast + demo identity.

import { BrowserRouter } from 'react-router-dom'
import AppRoutes from './routes/AppRoutes'
import { ToastProvider } from './components/Toasts'
import { DemoUserProvider } from './context/DemoUserContext'

export default function App() {
  return (
    <BrowserRouter>
      <DemoUserProvider>
        <ToastProvider>
          <AppRoutes />
        </ToastProvider>
      </DemoUserProvider>
    </BrowserRouter>
  )
}
