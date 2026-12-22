/** Lets global shortcuts (⌘E, ⌘I, ⌘T, ⌘⇧M, ⌘S) reach the Gantt chart that's on screen. */
export interface PlanActions {
  /** Which project the mounted chart shows */
  projectId: string
  editing: boolean
  startEdit(): void
  addInitiative(): void
  addTask(): void
  addMilestone(): void
  save(): void
  /** Tag picker / link editor for the selected initiative or task (while editing) */
  openTags(): void
  openLink(): void
}

export const planBridge: { current: PlanActions | null } = { current: null }
