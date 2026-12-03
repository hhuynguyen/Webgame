import { AnimatePresence, motion } from 'framer-motion';
import { CheckCircle2 } from 'lucide-react';
import { useToastStore } from '../../stores/toastStore';

export function Toaster() {
  const toasts = useToastStore((s) => s.toasts);
  return (
    <div aria-live="polite" className="pointer-events-none fixed inset-x-0 bottom-6 z-[60] flex flex-col items-center gap-2 px-4">
      <AnimatePresence>
        {toasts.map((toast) => (
          <motion.div
            key={toast.id}
            initial={{ opacity: 0, y: 24, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -16, transition: { duration: 0.15 } }}
            transition={{ type: 'spring', stiffness: 420, damping: 30 }}
            className="glass flex items-center gap-2 rounded-full px-4 py-2 text-sm font-medium text-heading shadow-card"
          >
            <CheckCircle2 aria-hidden="true" className="h-4 w-4 text-mint" strokeWidth={1.75} />
            {toast.message}
          </motion.div>
        ))}
      </AnimatePresence>
    </div>
  );
}
