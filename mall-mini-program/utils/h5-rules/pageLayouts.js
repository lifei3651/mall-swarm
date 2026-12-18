// Generated from mall-shop-web/src/utils/pageLayouts.js. Do not edit.
// Pure shared presentation protocol. No prices, permissions, inventory or feature gates.
const PAGE_LAYOUT_OPTIONS = {
  home: ['standard', 'product-focus', 'category-focus', 'campaign-feed'],
  category: ['list', 'directory', 'showcase', 'scenario'],
  product: ['standard', 'inset'],
}
const LAYOUT_PLATFORMS = ['h5', 'mini', 'app']
const object = value => value && typeof value === 'object' && !Array.isArray(value) ? value : {}
const valid = (page, value) => PAGE_LAYOUT_OPTIONS[page]?.includes(value)
const extra = config => {
  try { return object(typeof config.extraConfigJson === 'string' ? JSON.parse(config.extraConfigJson) : config.extraConfigJson) } catch (_) { return {} }
}

const normalizePageLayouts = (config = {}) => {
  config = object(config)
  const ext = extra(config)
  const raw = object(config.pageLayouts || ext.pageLayouts)
  const supported = raw.version === 1
  const home = valid('home', config.layoutTemplate || ext.layoutTemplate) ? config.layoutTemplate || ext.layoutTemplate : 'standard'
  const guide = config.categoryGuideTemplate || ext.categoryGuideTemplate
  const legacy = { home, category: home === 'category-focus' ? (valid('category', guide) && guide !== 'list' ? guide : 'directory') : 'list', product: 'standard' }
  const shared = Object.fromEntries(Object.keys(PAGE_LAYOUT_OPTIONS).map(page => [page,
    supported && valid(page, object(raw.shared)[page]) ? raw.shared[page] : legacy[page],
  ]))
  const platforms = Object.fromEntries(LAYOUT_PLATFORMS.map(platform => [platform,
    Object.fromEntries(Object.entries(supported ? object(object(raw.platforms)[platform]) : {})
      .filter(([page, value]) => Object.prototype.hasOwnProperty.call(PAGE_LAYOUT_OPTIONS, page) && valid(page, value))),
  ]))
  return { version: 1, shared, platforms }
}

const resolvePageLayouts = (config = {}, platform = 'h5') => {
  const normalized = normalizePageLayouts(config)
  return { ...normalized.shared, ...(LAYOUT_PLATFORMS.includes(platform) ? normalized.platforms[platform] : {}) }
}

// Every target is checked, not only the platform currently visible in the editor.
const hasEmptyDirectoryLayout = (config = {}) => {
  const ext = extra(config)
  const enabled = value => ![false, 0, '0', 'false'].includes(value)
  const empty = ['primaryCategories', 'subcategories', 'hotProducts'].every(key => {
    const field = `categoryGuide${key[0].toUpperCase()}${key.slice(1)}Enabled`
    return !enabled(config[field] ?? object(ext.categoryGuideModules)[key])
  })
  return empty && ['shared', ...LAYOUT_PLATFORMS].some(platform => resolvePageLayouts(config, platform).category === 'directory')
}

// Only the published, versioned presentation can affect a storefront. Template
// drafts, unsupported versions and arbitrary CSS class names are never applied.
function resolveHomeDesign(config = {}) {
  const design = object(extra(object(config)).homeDesign)
  if (design.version !== 1) return null
  const story = object(design.story)
  const text = (value, max) => typeof value === 'string' ? Array.from(value.trim()).slice(0, max).join('') : ''
  return {
    version: 1,
    style: ['story', 'focus', 'catalog'].includes(design.style) ? design.style : 'classic',
    productLayout: ['single', 'double'].includes(design.productLayout) ? design.productLayout : 'auto',
    story: { title: text(story.title, 24), subtitle: text(story.subtitle, 60) },
  }
}

// Keep the mini-program's original module defaults and legacy discovery split.
// New designs share this ordering across all clients, even after restoring a version.
const homeTypes = ['banner', 'notice', 'category', 'live', 'newArrivals', 'trust', 'products', 'story']
function shown(value, fallback = true) {
  if ([false, 0, '0', 'false'].includes(value)) return false
  if ([true, 1, '1', 'true'].includes(value)) return true
  return fallback
}
function resolveHomeSections(config = {}, design = resolveHomeDesign(config)) {
  config = object(config)
  const ext = extra(config)
  const source = Array.isArray(config.homeModules) && config.homeModules.length ? config.homeModules : ext.homeModules
  const saved = new Map()
  for (const item of Array.isArray(source) ? source : []) {
    if (!item) continue
    const items = item.type === 'discovery' ? [{ ...item, type: 'live' }, { ...item, type: 'newArrivals', sort: Number(item.sort || 4) + .1 }] : [item]
    for (const entry of items) if (homeTypes.includes(entry.type) && !saved.has(entry.type)) saved.set(entry.type, entry)
  }
  const visible = {
    category: shown(config.showHomeCategories ?? ext.showHomeCategories),
    trust: shown(config.showTrustStrip ?? ext.showTrustStrip, false),
    live: shown(config.liveSquareEnabled ?? ext.liveSquareEnabled),
    newArrivals: shown(config.newArrivalsEnabled ?? ext.newArrivalsEnabled),
    story: Boolean(design?.story.title),
  }
  return homeTypes.map((type, i) => {
    const item = saved.get(type) || {}
    const sort = Number(item.sort)
    return { type, enabled: shown(item.enabled, type !== 'story') && visible[type] !== false, sort: Number.isFinite(sort) && sort > 0 ? sort : i + 1 }
  }).sort((a, b) => a.sort - b.sort)
    // Keep a hidden products slot for temporary search/category results.
    .filter(item => item.enabled || (design && item.type === 'products'))
}

module.exports = { PAGE_LAYOUT_OPTIONS, LAYOUT_PLATFORMS, normalizePageLayouts, resolvePageLayouts, hasEmptyDirectoryLayout, resolveHomeDesign, resolveHomeSections }
