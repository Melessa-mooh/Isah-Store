type Category = { id: string; name: string; parentId?: string | null }

export function categoryOptions(categories: Category[]) {
  const sorted = [...categories].sort((a, b) => a.name.localeCompare(b.name))
  const visited = new Set<string>()
  const result: { value: string; label: string; depth: number }[] = []
  function visit(item: Category, depth: number) {
    if (visited.has(item.id)) return
    visited.add(item.id)
    result.push({ value: item.id, label: item.name, depth })
    for (const child of sorted) if (child.parentId === item.id) visit(child, depth + 1)
  }
  for (const item of sorted) if (!item.parentId) visit(item, 0)
  for (const item of sorted) visit(item, 0)
  return result
}
