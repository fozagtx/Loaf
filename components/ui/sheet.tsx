"use client"

import { X } from "lucide-react"
import { useEffect, useId, useRef } from "react"

import { buttonVariants } from "@/components/ui/button"

/** A sheet from the bottom on phones, a card in the middle on bigger screens. */
export function Sheet({ open, onClose, title, children }: { open: boolean; onClose: () => void; title: string; children: React.ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null)
  const id = useId()

  useEffect(() => {
    const dialog = ref.current
    if (open && !dialog?.open) dialog?.showModal()
    if (!open && dialog?.open) dialog.close()
  }, [open])

  return (
    <dialog
      ref={ref}
      aria-labelledby={id}
      // React hands on the close of a sheet that was opened from inside this one.
      onClose={(e) => e.target === e.currentTarget && onClose()}
      onClick={(e) => e.target === e.currentTarget && onClose()}
      className="fixed inset-x-0 top-auto bottom-0 m-0 max-h-[92dvh] w-full max-w-none overflow-y-auto overscroll-contain rounded-t-[28px] bg-card text-ink outline-none open:animate-in open:duration-200 open:fade-in open:slide-in-from-bottom-4 motion-reduce:animate-none sm:inset-0 sm:m-auto sm:h-fit sm:max-w-md sm:rounded-[28px]"
    >
      {open && (
        <div className="p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] sm:p-7">
          <div className="flex items-center justify-between gap-4">
            <h2 id={id} className="text-2xl leading-tight font-semibold wrap-anywhere sm:text-3xl">
              {title}
            </h2>
            <button type="button" aria-label="Close" onClick={onClose} className={buttonVariants({ variant: "neutral", size: "icon-lg", className: "shrink-0" })}>
              <X />
            </button>
          </div>
          <div className="mt-4">{children}</div>
        </div>
      )}
    </dialog>
  )
}
