// 按当前可见的直推分支排版。父节点位于各子分支中间，收起后不为隐藏节点留白。
// 用两次迭代代替递归，避免深层级耗尽调用栈。
export const cardWidth = 232
const column = cardWidth + 66
const gap = 16
const pad = 30
export const twoColumnWidth = 2 * pad + column + cardWidth

export function layoutBranches(root, pageSize) {
  const nodes = [{ branch: root, x: pad }]
  const seen = new Set([root.person.id])
  let repeated = false
  let width = 0
  for (const node of nodes) {
    width = Math.max(width, node.x + cardWidth + pad)
    node.children = []
    const branch = node.branch
    node.pages = Math.ceil(branch.person.directCount / pageSize)
    node.paged = branch.rows && node.pages > 1
    node.height = 94 + (node.paged || branch.error ? 34 : 0)
    for (const child of branch.rows || []) {
      if (seen.has(child.person.id)) {
        repeated = true
        continue
      }
      seen.add(child.person.id)
      const next = { branch: child, x: node.x + column }
      node.children.push(next)
      nodes.push(next)
    }
  }
  for (let i = nodes.length - 1; i >= 0; i--) {
    const node = nodes[i]
    node.span = Math.max(node.height, node.children.reduce((h, child) => h + child.span + gap, -gap))
  }
  nodes[0].top = pad
  for (const node of nodes) {
    node.y = node.top + (node.span - node.height) / 2
    let top = node.top + (node.children.length === 1 ? (node.span - node.children[0].span) / 2 : 0)
    for (const child of node.children) {
      child.top = top
      top += child.span + gap
      const start = node.x + cardWidth
      const middle = start + (column - cardWidth) / 2
      const a = node.y + node.height / 2
      const b = child.top + child.span / 2
      child.line = `M ${start} ${a} C ${middle + 12} ${a} ${middle - 12} ${b} ${child.x} ${b}`
    }
  }
  return { nodes, width, height: nodes[0].span + 2 * pad, repeated }
}
