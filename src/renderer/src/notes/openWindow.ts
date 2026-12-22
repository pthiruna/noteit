import { useNotes } from '../store/notes'

/** Open a note in its own window (saving first so the new window sees the latest text) */
export async function openNoteInWindow(id: string | null | undefined): Promise<void> {
  if (!id) return
  await useNotes.getState().save()
  await window.api.openNoteWindow(id)
}
