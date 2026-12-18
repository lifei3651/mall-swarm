// 仅遍历已经展开的会员，两个方向共用同一棵树。深层级也不递归。
export function layoutBranches(root, pageSize, direction = 'down') {
  const nodes = [{ branch: root, depth: 0 }]
  const seen = new Set([root.person.id])
  let repeated = false
  for (const node of nodes) {
    node.children = []
    const branch = node.branch
    node.pages = Math.ceil(branch.person.directCount / pageSize)
    node.paged = branch.rows && node.pages > 1
    node.height = (direction === 'down' ? 112 : 94) + (node.paged || branch.error ? 34 : 0)
    for (const child of branch.rows || []) {
      if (seen.has(child.person.id)) {
        repeated = true
        continue
      }
      seen.add(child.person.id)
      const next = { branch: child, depth: node.depth + 1 }
      node.children.push(next)
      nodes.push(next)
    }
  }
  const bounds = direction === 'down' ? topDown(nodes) : leftRight(nodes)
  return { nodes, repeated, ...bounds }
}

// 每层共用同一条基线。卡片优先排在邀请人正下方，给同层其余直推留足位置。
// 画布以最宽的一层为准，展开一支不会为邻近的叶子额外留出整棵子树的宽度。
function topDown(nodes) {
  const cardWidth = 164
  const step = cardWidth + 14
  const levels = []
  let columns = 1
  for (const node of nodes) {
    const row = levels[node.depth] ??= { items: [], height: 0 }
    row.items.push(node)
    row.height = Math.max(row.height, node.height)
    columns = Math.max(columns, row.items.length)
  }
  const width = 40 + cardWidth + (columns - 1) * step
  nodes[0].x = (width - cardWidth) / 2
  let y = 28
  for (const [depth, row] of levels.entries()) {
    const bottom = y + row.height
    const nextY = bottom + 56
    let available = (columns - (levels[depth + 1]?.items.length || 0)) * step
    let left = 20
    for (const node of row.items) {
      node.y = y
      if (!node.children.length) continue
      const ideal = node.x - (node.children.length - 1) * step / 2
      const offset = Math.min(available, Math.max(0, ideal - left))
      available -= offset
      left += offset
      const from = node.x + cardWidth / 2
      for (const child of node.children) {
        child.x = left
        const to = left + cardWidth / 2
        child.line = `M ${from} ${y + node.height} V ${bottom} C ${from} ${bottom + 38} ${to} ${nextY - 38} ${to} ${nextY}`
        left += step
      }
    }
    y = nextY
  }
  return { width, height: y - 28, cardWidth, fitWidth: width }
}

function leftRight(nodes) {
  const cardWidth = 232
  const column = cardWidth + 66
  const gap = 16
  const pad = 30
  const width = 2 * pad + nodes.at(-1).depth * column + cardWidth
  for (let i = nodes.length - 1; i >= 0; i--) {
    const node = nodes[i]
    node.x = pad + node.depth * column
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
  return { width, height: nodes[0].span + 2 * pad, cardWidth, fitWidth: Math.min(width, 2 * pad + column + cardWidth) }
}
