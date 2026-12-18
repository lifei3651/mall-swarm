// Templates are presentation only. Live/new-arrival visibility remains owned by 独立页面.
import { resolveHomeSections } from '../../../mall-shop-web/src/utils/pageLayouts.js'

export const homePresets = [
  { style: 'story', label: '品牌故事', productLayout: 'double',
    order: ['banner', 'story', 'category', 'notice', 'live', 'newArrivals', 'products', 'trust'] },
  { style: 'focus', label: '爆款主推', productLayout: 'single',
    order: ['products', 'banner', 'newArrivals', 'live', 'category', 'notice', 'trust', 'story'] },
  { style: 'catalog', label: '分类选购', productLayout: 'double',
    order: ['category', 'notice', 'products', 'newArrivals', 'live', 'banner', 'trust', 'story'] },
]
const types = homePresets[0].order
const independent = new Set(['live', 'newArrivals'])
export const emptyHomeDesign = () => ({
  version: 1, style: 'classic', productLayout: 'auto', story: { title: '', subtitle: '' },
})

export function homeSnapshot(form) {
  const { style, productLayout, story } = form.homeDesign || emptyHomeDesign()
  const homeModules = form.homeModules.map(({ type, enabled }, i) => ({
    type, enabled: type === 'category' ? !!enabled && form.showHomeCategories === 1
      : type === 'trust' ? form.showTrustStrip === 1 : !!enabled, sort: i + 1,
  }))
  if (!homeModules.some(m => m.type === 'story')) {
    homeModules.push({ type: 'story', enabled: false, sort: homeModules.length + 1 })
  }
  return {
    homeDesign: { version: 1, style, productLayout, story: { title: story.title.trim(), subtitle: story.subtitle.trim() } },
    homeModules,
  }
}

export function designProblem(form) {
  const { homeDesign, homeModules } = homeSnapshot(form)
  const { title, subtitle } = homeDesign.story
  if (homeModules.some(m => m.type === 'story' && m.enabled) && !title) return '请填写品牌故事标题，或隐藏品牌故事'
  if (/[<>]/.test(title + subtitle) || title.length > 24 || subtitle.length > 60) return '品牌故事请使用规定长度内的纯文本，不含尖括号'
  if (homeModules.length !== types.length || types.some(t => !homeModules.some(m => m.type === t))) return '首页模块无法识别，请刷新后检查'
  if (!resolveHomeSections({ ...form, homeModules }, homeDesign).some(m => m.enabled)) return '请至少展示一个首页模块'
  return ''
}

export function presetLayout(form, preset) {
  const result = homeSnapshot(form)
  const design = result.homeDesign
  design.style = preset.style
  design.productLayout = preset.productLayout
  if (preset.style === 'story' && !design.story.title) {
    design.story.title = (form.brandName?.trim() || '品牌故事').slice(0, 24)
  }
  result.homeModules = preset.order.map((type, i) => {
    let enabled = result.homeModules.find(m => m.type === type)?.enabled ?? false
    if (type === 'story') enabled = preset.style === 'story'
    if (type === 'products' || (type === 'category' && preset.style === 'catalog')) enabled = true
    return { type, enabled, sort: i + 1 }
  })
  return result
}

// Copy only the known fields. A saved layout cannot change business modes, campaigns,
// theme, platform overrides, feature placement, navigation or product data.
export function applyHomeLayout(form, layout) {
  const { homeDesign: design, homeModules: modules } = layout || {}
  if (design?.version !== 1 || !['classic', 'story', 'focus', 'catalog'].includes(design.style)
    || !['auto', 'single', 'double'].includes(design.productLayout)
    || typeof design.story?.title !== 'string' || typeof design.story?.subtitle !== 'string'
    || !Array.isArray(modules) || modules.length !== types.length
    || types.some(t => !modules.some(m => m?.type === t))
    || modules.some(m => typeof m.enabled !== 'boolean')) throw new Error('模板格式不支持，请刷新后重试')
  const homeModules = modules.map(({ type, enabled }, i) => {
    const current = form.homeModules.find(m => m.type === type)
    return { ...current, type, enabled: independent.has(type) ? !!current?.enabled : enabled, sort: i + 1 }
  })
  return {
    homeDesign: { version: 1, style: design.style, productLayout: design.productLayout,
      story: { title: design.story.title, subtitle: design.story.subtitle } },
    homeModules,
    showHomeCategories: Number(homeModules.find(m => m.type === 'category').enabled),
    showTrustStrip: Number(homeModules.find(m => m.type === 'trust').enabled),
  }
}
