import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { commerceEnv } from './helpers/commerce-env.mjs'

const plain = value => JSON.parse(JSON.stringify(value))
const tick = () => new Promise(resolve => setImmediate(resolve))
const prices = { '1': 89, '2': 0.01 }
const event = (key, selected) => ({ currentTarget: { dataset: { key } }, detail: { value: selected ? ['selected'] : [] } })

async function ready(order = () => ({ checkoutId: '44', order: { id: '45' } })) {
  const env = commerceEnv(({ url, data }) => {
    const match = url.match(/^\/shop\/products\/([12])$/)
    if (match) return { product: { id: match[1], productName: match[1] === '1' ? '复购补充装' : '测试商品', status: 1, salePrice: prices[match[1]], stock: 99 }, skus: [] }
    if (url.endsWith('/purchase-limit/check')) return { allowed: true }
    if (url === '/shop/addresses') return [{ id: '11', isDefault: 1 }]
    if (url === '/shop/pay/config') return { wechatPayEnabled: true }
    if (url === '/shop/business-config') return { couponEnabled: 0, balanceTransactionsEnabled: 1 }
    if (url === '/shop/wallet/summary') return { balance: '1000.00', hasPaymentPassword: true }
    if (url === '/shop/orders/freight-quote') {
      const amount = data.items.reduce((sum, item) => sum + prices[item.productId] * item.quantity, 0).toFixed(2)
      return { productAmount: amount, freightAmount: '0.00', payAmount: amount }
    }
    if (url === '/payment/checkVerify') return { needVerify: false }
    if (url === '/shop/orders') return order(data)
    throw new Error(`Unexpected synthetic request: ${url}`)
  })
  env.wx.showLoading = () => {}
  env.wx.hideLoading = () => {}
  env.wx.redirectTo = ({ url }) => env.routes.push(url)
  const cart = env.load('utils/cart'), page = env.page('cart')
  for (const productId of ['1', '2']) cart.add({ productId, salePrice: prices[productId], quantity: 1 })
  page.onShow(); await tick()
  assert.equal(page.data.checking, false)
  return { env, cart, page }
}

function choose(page, ids) {
  for (const id of ['1', '2']) page.toggle(event(`${id}:0`, ids.includes(id)))
}

async function confirmation(env, page) {
  await page.checkout()
  assert.equal(env.routes.at(-1), '/pages/checkout/index')
  page.onHide()
  const checkout = env.page('checkout')
  checkout.onLoad()
  checkout.setData({ payType: 'BALANCE' })
  await checkout.onShow()
  assert.equal(checkout.data.loadError, '')
  assert.equal(checkout.data.quoteReady, true, checkout.data.quoteError)
  return checkout
}

test('逐件勾选和全选在普通购物车可见，管理只显示删除，结算只显示于普通态', () => {
  const view = readFileSync(new URL('../pages/cart/index.wxml', import.meta.url), 'utf8')
  for (const name of ['row-selector', 'select-all']) {
    const element = view.match(new RegExp(`<view[^>]*class="${name}"[^>]*>`))?.[0]
    assert.ok(element, name)
    assert.doesNotMatch(element, /wx:if|wx:hidden/, name)
  }
  assert.match(view, /<button[^>]*wx:if="\{\{manageMode\}\}"[^>]*bindtap="removeSelected"/)
  assert.match(view, /<button[^>]*wx:if="\{\{!manageMode\}\}"[^>]*bindtap="checkout"/)
})

for (const ids of [['1'], ['2'], ['1', '2']]) test(`选中${ids.join('+')}：金额、确认页、报价与落单范围一致，未选商品保留`, async () => {
  const { env, cart, page } = await ready()
  choose(page, ids)
  const total = ids.reduce((sum, id) => sum + prices[id], 0).toFixed(2)
  assert.equal(page.data.total, total)
  assert.equal(page.data.count, ids.length)
  assert.equal(page.data.selectedKinds, ids.length)
  assert.equal(page.data.allSelected, ids.length === 2)
  const checkout = await confirmation(env, page)
  assert.deepEqual(plain(checkout.data.rows.map(row => row.productId)), ids)
  assert.equal(checkout.data.payTotal, total)
  const items = ids.map(productId => ({ productId, quantity: 1 }))
  assert.deepEqual(env.calls.find(call => call.url === '/shop/orders/freight-quote').data.items, items)
  await checkout.submit()
  const submits = env.calls.filter(call => call.url === '/shop/orders')
  assert.equal(submits.length, 1)
  assert.deepEqual(submits[0].data.items, items)
  assert.equal(submits[0].data.addressId, '11')
  assert.ok(submits[0].idempotencyKey)
  assert.deepEqual(cart.list().map(row => row.productId), ['1', '2'].filter(id => !ids.includes(id)))
  page.onShow(); await tick()
  assert.equal(page.data.count, 0)
  assert.equal(cart.list().every(row => !row.selected), true)
  checkout.onHide()
})

test('全不选禁止结算，全选入口可恢复所有商品', async () => {
  const { env, cart, page } = await ready()
  page.toggleAll({ detail: { value: [] } })
  assert.equal(page.data.count, 0)
  assert.equal(page.data.total, '0.00')
  await page.checkout()
  assert.equal(env.routes.length, 0)
  assert.equal(env.calls.some(call => call.url === '/shop/orders'), false)
  assert.match(env.notices.join(), /请先选择商品/)
  page.toggleAll({ detail: { value: ['selected'] } })
  assert.equal(page.data.allSelected, true)
  assert.equal(page.data.total, '89.01')
  assert.equal(cart.selected().length, 2)
})

test('已选和未选商品改数量不改变勾选；结算返回及管理切换仍保留选择', async () => {
  const { env, cart, page } = await ready()
  choose(page, ['2'])
  for (const id of ['1', '2']) {
    await page.quantityCommit({ currentTarget: { dataset: { key: `${id}:0` } }, detail: { value: '3' } })
  }
  assert.equal(page.data.count, 3)
  assert.equal(page.data.totalCount, 6)
  assert.equal(page.data.total, '0.03')
  assert.equal(cart.list().find(row => row.productId === '1').selected, false)
  const checkout = await confirmation(env, page)
  assert.deepEqual(plain(checkout.data.rows.map(row => [row.productId, row.quantity])), [['2', 3]])
  checkout.onHide(); page.onShow(); await tick()
  page.toggleManage(); page.toggleManage()
  assert.equal(page.data.manageMode, false)
  assert.equal(page.data.count, 3)
  assert.equal(page.data.total, '0.03')
  assert.deepEqual(cart.selected().map(row => row.productId), ['2'])
  assert.equal(env.calls.some(call => call.url === '/shop/orders'), false)
})

test('订单创建途中返回并改选另一件，响应仅清除本次提交商品', async () => {
  let complete
  const { env, cart, page } = await ready(() => new Promise(resolve => { complete = resolve }))
  choose(page, ['2'])
  const checkout = await confirmation(env, page)
  const pending = checkout.submit()
  assert.deepEqual(env.calls.find(call => call.url === '/shop/orders').data.items, [{ productId: '2', quantity: 1 }])
  checkout.onHide(); page.onShow(); await tick()
  choose(page, ['1'])
  complete({ checkoutId: '44', order: { id: '45' } }); await pending
  assert.deepEqual(cart.list().map(row => [row.productId, row.selected]), [['1', true]])
  assert.equal(env.routes.some(url => url.includes('autoPay')), false)
})

test('订单创建失败不清除已选或未选商品，可返回继续选择', async () => {
  const { env, cart, page } = await ready(() => { throw new Error('合成网络错误') })
  choose(page, ['2'])
  const checkout = await confirmation(env, page)
  await checkout.submit()
  assert.equal(cart.list().length, 2)
  assert.deepEqual(cart.selected().map(row => row.productId), ['2'])
  checkout.onHide(); page.onShow(); await tick()
  assert.equal(page.data.total, '0.01')
})
