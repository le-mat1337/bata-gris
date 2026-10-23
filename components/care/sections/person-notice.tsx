"use client"
import * as AlertDialog from "@radix-ui/react-alert-dialog"

/** Aviso de los botones que remiten a administración («Editar a …», «Eliminar»). */
export function PersonNotice({ notice, onClose, returnFocus }: { notice: { title: string; text: string } | null; onClose: () => void; returnFocus?: () => HTMLElement | null }) {
  return (
    <AlertDialog.Root open={Boolean(notice)} onOpenChange={(o) => !o && onClose()}>
      <AlertDialog.Portal>
        <AlertDialog.Overlay className="fixed inset-0 z-50 bg-[#211a2e66]" />
        <AlertDialog.Content
          className="cuidado-dialog fixed left-1/2 top-1/2 z-50 w-[calc(100%-2rem)] max-w-[440px] -translate-x-1/2 -translate-y-1/2 p-6"
          onCloseAutoFocus={(e) => {
            const el = returnFocus?.()
            if (!el?.isConnected) return
            e.preventDefault()
            el.focus()
          }}
        >
          <AlertDialog.Title className="text-[1.375rem]">{notice?.title}</AlertDialog.Title>
          <AlertDialog.Description className="mt-3 text-care-muted">{notice?.text}</AlertDialog.Description>
          <AlertDialog.Action className="cuidado-btn mt-6 w-full">Entendido</AlertDialog.Action>
        </AlertDialog.Content>
      </AlertDialog.Portal>
    </AlertDialog.Root>
  )
}
