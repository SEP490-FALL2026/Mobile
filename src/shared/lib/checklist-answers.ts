export type ChecklistAnswers = Record<string, 'YES' | 'NO'>

export type ChecklistSelection = {
  answers: ChecklistAnswers
  beforeSelectAll?: ChecklistAnswers
}

export function toggleChecklistYes(
  selection: ChecklistSelection,
  personItems: readonly { code: string }[]
): ChecklistSelection {
  if (personItems.length === 0) return selection

  const { answers, beforeSelectAll } = selection
  const allYes = personItems.every(({ code }) => answers[code] === 'YES')
  if (allYes) {
    if (beforeSelectAll) return { answers: beforeSelectAll }

    const remaining = { ...answers }
    for (const { code } of personItems) delete remaining[code]
    return { answers: remaining }
  }

  const next = { ...answers }
  for (const { code } of personItems) next[code] = 'YES'
  return { answers: next, beforeSelectAll: answers }
}
