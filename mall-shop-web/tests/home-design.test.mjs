import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { parse } from 'vue/compiler-sfc'
import { computed, createSSRApp, h, ref } from 'vue'
import { renderToString } from 'vue/server-renderer'
import { resolvePageLayouts, resolveHomeDesign } from '../src/utils/pageLayouts.js'
import { readDisplayExtraConfig, resolveHomeModules } from '../src/utils/displayConfig.js'

const mini = createRequire(import.meta.url)('../../mall-mini-program/utils/display-config.js')
const design = { version: 1, style: 'story', productLayout: 'single', story: { title: '  清茶 <b>春</b>  ', subtitle: '茶园手记' } }
const modules = ['live', 'story', 'products', 'newArrivals'].map((type, i) => ({ type, sort: i + 1, enabled: true }))
const config = (homeDesign, homeModules = modules) => ({ extraConfigJson: JSON.stringify({ homeDesign, homeModules }) })

test('首页自由装修只接受 v1 展示字段，无效配置和未知版本保持原行为', () => {
  for (const invalid of [undefined, null, { version: 2 }, { ...design, version: '1' }]) {
    const source = config(invalid)
    assert.equal(resolveHomeDesign(source), null)
    assert.equal(mini.home(source).homeDesign, null)
  }
  const dirty = config({ version: 1, style: 'bad class', productLayout: 'grid', price: 4, story: { title: '茶🌿'.repeat(20), subtitle: '文'.repeat(65) } })
  assert.deepEqual(resolveHomeDesign(dirty), { version: 1, style: 'classic', productLayout: 'auto', story: { title: '茶🌿'.repeat(12), subtitle: '文'.repeat(60) } })
})
test('三端模块开关和排序一致，故事需明确开启且有标题，装修与活动版型互不覆盖', () => {
  for (const style of ['classic', 'story', 'focus', 'catalog']) for (const productLayout of ['auto', 'single', 'double']) {
    const source = { ...config({ ...design, style, productLayout }, [...modules, ...modules]), layoutTemplate: 'campaign-feed', liveSquareEnabled: 0 }
    const before = JSON.stringify(source)
    const native = mini.home(source)
    assert.deepEqual(native.homeDesign, resolveHomeDesign(source))
    assert.equal(native.homeDesign.style, style)
    assert.equal(native.homeDesign.productLayout, productLayout)
    assert.deepEqual(native.homeModules, resolveHomeModules(source))
    assert.deepEqual(native.homeModules.map(m => m.type), ['banner', 'notice', 'story', 'category', 'products', 'newArrivals'])
    assert.equal(native.layoutTemplate, 'campaign-feed')
    assert.equal(resolvePageLayouts(source, 'app').home, 'campaign-feed')
    assert.equal(JSON.stringify(source), before)
  }
  for (const source of [config({ ...design, story: { title: '  ' } }), config(design, []), config(design, [{ type: 'story', enabled: false }])]) {
    assert.ok(!resolveHomeModules(source).some(m => m.type === 'story'))
  }
})

// Use the real template with isolated local data. No router, network or browser.
const descriptor = parse(readFileSync(new URL('../src/views/HomeView.vue', import.meta.url), 'utf8')).descriptor
const setup = descriptor.scriptSetup.content.replace(/^import .+$/gm, '')
const bindings = [...setup.matchAll(/^const (\w+) =/gm)].map(m => m[1])
const context = {
  ref, computed, resolveHomeModules, resolveHomeDesign, readDisplayExtraConfig, resolvePageLayouts,
  useCart: () => ({ getProductQuantity: () => 0 }), useRouter: () => ({}), useRoute: () => ({}),
  money: n => Number(n).toFixed(2), productCardImage: url => url, resolveBusinessEntries: () => [],
  watch() {}, onMounted() {}, onUnmounted() {}, layoutPlatform: 'h5',
}
const makePage = new Function(...Object.keys(context), setup + '\nreturn {' + bindings + ', getProductQuantity, money}')
async function render(displayConfig, keyword = '', category = '') {
  const data = makePage(...Object.values(context))
  const product = { id: 2, productName: '春茶', status: 1, salePrice: 88.20, stock: 8, salesCount: 0 }
  data.home.value = { displayConfig, liveRooms: [{ room: { id: 1, title: '采茶直播' } }], newArrivals: [product] }
  data.products.value = [product]
  data.loading.value = false
  data.searchedKeyword.value = keyword
  data.query.value.categoryName = category
  const app = createSSRApp({ template: descriptor.template.content, setup: () => ({ ...data, applyImageFallback() {} }) })
  app.component('RouterLink', { render() { return h('a', this.$slots.default()) } })
  for (const name of ['Search','X','ProductListSkeleton','ConfirmDialog','ChevronRight','Flame','Megaphone','Radio','ShoppingCart','Sparkles','PackageOpen','Plus','Minus']) app.component(name, () => null)
  return renderToString(app)
}
test('H5 实际模板按自由顺序拆开直播新品，纯文本故事不执行标签，保留原售价与加购', async () => {
  const html = await render(config(design))
  assert.match(html, /design-story products-single/)
  assert.match(html, /home-live-section.*清茶 &lt;b&gt;春&lt;\/b&gt;.*home-product-section.*home-new-arrivals-section/s)
  assert.equal(html.match(/home-feature-row/g).length, 2)
  assert.match(html, /<strong>88<\/strong>.*\.20.*立即加购/s)
  for (const legacy of [undefined, { ...design, version: 2 }]) {
    const old = await render(config(legacy))
    assert.equal(old.match(/home-feature-row/g).length, 1)
    assert.doesNotMatch(old, /home-story|design-story|products-single/)
  }
})
test('H5 隐藏商品模块时保留搜索与分类结果，退出筛选恢复隐藏', async () => {
  const source = config(design, [{ type: 'products', enabled: false }])
  assert.doesNotMatch(await render(source), /home-product-section/)
  assert.match(await render(source, '春茶'), /home-product-section.*清除筛选.*立即加购/s)
  assert.match(await render(source, '', '绿茶'), /home-product-section.*清除筛选.*立即加购/s)
  assert.doesNotMatch(await render(config(undefined, [{ type: 'products', enabled: false }]), '春茶'), /home-product-section/)
})
