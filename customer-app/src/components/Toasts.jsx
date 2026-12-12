// Small toast system: toasts state + <Toasts/> renderer + useToasts hook.

import { createContext, useCallback, useContext, useState } from 'react'
import { CheckCircle2, Info, AlertCircle, X } from 'lucide-react'

const ToastContext = createContext(() => {})

const ICONS = {
  success: CheckCircle2,
  info: Info,
  error: AlertCircle,
}

export function ToastProvider({ children }) {
  const [toasts, setToasts] = useState([])

  const push = useCallback((message, tone = 'info') => {
    const id = Math.random().toString(36).slice(2)
    setToasts((prev) => [...prev.slice(-3), { id, message, tone }])
    setTimeout(() => {
      setToasts((prev) => prev.filter((toast) => toast.id !== id))
    }, 4500)
  }, [])

  const dismiss = (id) => setToasts((prev) => prev.filter((toast) => toast.id !== id))

  return (
    <ToastContext.Provider value={push}>
      {children}
      <div className="toast-stack" aria-live="polite">
        {toasts.map((toast) => {
          const Icon = ICONS[toast.tone] ?? Info
          return (
            <div key={toast.id} className={`toast toast-${toast.tone}`}>
              <Icon size={16} strokeWidth={2} aria-hidden="true" />
              <span>{toast.message}</span>
              <button className="icon-btn" onClick={() => dismiss(toast.id)} aria-label="Dismiss">
                <X size={13} />
              </button>
            </div>
          )
        })}
      </div>
    </ToastContext.Provider>
  )
}

export function useToasts() {
  return useContext(ToastContext)
}
