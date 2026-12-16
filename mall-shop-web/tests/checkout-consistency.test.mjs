import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import vm from 'node:vm'
import { computed, nextTick, ref, watch } from 'vue'
import { parseChineseAddress } from '../src/utils/addressParser.js'
import { availablePaymentType, balanceTransactionsEnabled } from '../src/utils/balanceMode.js'
import { couponQuoteValid } from '../src/utils/couponAmounts.js'
import { joinAddress } from '../src/utils/format.js'
import { isValidMainlandPhone } from '../src/utils/phone.js'

const source = readFileSync(new URL('../src/views/CheckoutView.vue', import.meta.url), 'utf8')
const script = source.split('<script setup>')[1].split('</script>')[0].replace(/^import .*$/gm, '')
const saved = { id: 1, isDefault: 1, receiverName: '李四', receiverPhone: '13900000000',
  province: '浙江省', city: '杭州市', district: '西湖区', detailAddress: '原地址1号' }
const response = data => Promise.resolve({ data })
const flush = () => new Promise(resolve => setImmediate(resolve))

function checkout(overrides = {}) {
  const context = {
    computed, ref, watch, nextTick, availablePaymentType, balanceTransactionsEnabled,
    parseChineseAddress, isValidMainlandPhone, joinAddress, couponQuoteValid,
    onMounted: fn => { context.mount = fn }, onBeforeUnmount() {}, onBeforeRouteLeave() {},
    window: { clearTimeout() {}, setTimeout() {}, clearInterval() {} },
    localStorage: { getItem: () => '{"id":1}' }, sessionStorage: { getItem() {}, removeItem() {} },
    useRoute: () => ({ query: {} }), useRouter: () => ({ push() {} }), hasShopSession: () => true,
    useCart: () => ({ checkoutItems: ref([{ id: 12, quantity: 1 }]), checkoutTotal: ref(0.1) }),
    validateCheckoutBusinessType: () => '', getHome: () => response({}), getMe: () => response({}),
    getPayConfig: () => response({}), getBusinessConfig: () => response({ balanceTransactionsEnabled: 1 }),
    getWalletSummary: () => response({ hasPaymentPassword: true, balance: 0.3 }),
    listAddresses: () => response([saved]),
    quoteFreight: () => response({ productAmount: 0.1, freightAmount: 0.2, payAmount: 0.3 }),
    checkPaymentVerify: () => response({ needVerify: false }),
    ...overrides,
  }
  vm.runInNewContext(script + `
    this.page = { form, editingAddress, selectedAddress, selectAddress, parsePastedAddress, addressPasteText,
      validate, ensurePendingOrder, payAmount, quoteReady, needSmsVerify, openAddressPage, pendingCheckoutId,
      sendVerifyCode, sendSetupPasswordCode, setupPasswordAndPay, setupPasswordForm, setupPasswordConfirm, setupPasswordError }`, context)
  context.mount()
  return context.page
}

test('结算粘贴地址后可核对新收件人，重新选用已存地址仍可报价', async () => {
  const page = checkout()
  await flush()
  assert.equal(page.selectedAddress.value.id, 1)
  page.addressPasteText.value = '张三 13800000000 湖南省长沙市岳麓区测试路9号'
  await page.parsePastedAddress()
  assert.equal(page.form.value.addressId, null)
  assert.equal(page.form.value.receiverName, '张三')
  assert.equal(page.selectedAddress.value, undefined)
  assert.equal(page.editingAddress.value, true)
  assert.equal(page.quoteReady.value, true)
  page.selectAddress(saved)
  await flush()
  assert.equal(page.form.value.receiverName, '李四')
  assert.equal(page.editingAddress.value, false)
  assert.equal(page.quoteReady.value, true)
})

test('粘贴只识别出手机号时不得拼接上一收件人的姓名和详细地址', async () => {
  const page = checkout()
  await flush()
  page.addressPasteText.value = '13800000000'
  await page.parsePastedAddress()
  assert.equal(page.form.value.receiverName, '')
  assert.equal(page.form.value.receiverDetailAddress, '')
  assert.equal(page.quoteReady.value, false)
})

test('余额与商品加运费恰好相等时，浮点尾差不会误报余额不足', async () => {
  const page = checkout()
  await flush()
  assert.equal(page.payAmount.value, 0.3)
  assert.equal(page.validate(), '')
})

test('只有最终报价触发短信验证，迟到的预估金额结果不能覆盖它', async () => {
  const requests = []
  const page = checkout({ checkPaymentVerify: amount => new Promise(resolve => requests.push({ amount, resolve })) })
  await flush()
  for (const req of requests.reverse()) {
    req.resolve({ data: { needVerify: req.amount === 0.3 } })
    await flush()
  }
  assert.equal(page.quoteReady.value, true)
  assert.equal(page.needSmsVerify.value, true)
  assert.deepEqual(requests.map(req => req.amount), [0.3])
})

test('切换账号后丢弃旧账号的结算备注和待支付跳转，原账号可恢复备注', async () => {
  const cache = new Map()
  const sessionStorage = { getItem: key => cache.get(key), setItem: (key, value) => cache.set(key, value), removeItem: key => cache.delete(key) }
  const first = checkout({ sessionStorage })
  await flush()
  first.form.value.remark = '只属于第一位顾客'
  first.openAddressPage('manage')
  const same = checkout({ sessionStorage })
  await flush()
  assert.equal(same.form.value.remark, first.form.value.remark)
  same.openAddressPage('manage')
  cache.set('pending_checkout_order', JSON.stringify({ checkoutId: 7, memberId: '1' }))
  const redirects = []
  const other = checkout({ sessionStorage, useRouter: () => ({ replace: to => redirects.push(to) }), localStorage: { getItem: () => '{"id":2}' } })
  await flush()
  assert.deepEqual(redirects, [])
  assert.equal(other.pendingCheckoutId.value, null)
  assert.equal(other.form.value.remark, '')
  assert.equal(cache.size, 0)
})

test('另一标签换号后，旧结算页不能继续创建订单或支付旧单', async () => {
  let id = 1
  const page = checkout({ localStorage: { getItem: () => JSON.stringify({ id }) } })
  await flush()
  id = 2
  assert.match(page.validate(), /账号已切换/)
  page.pendingCheckoutId.value = 9
  await assert.rejects(page.ensurePendingOrder(), /账号已切换/)
})

test('H5 两种短信发送在首次请求返回前拦住重复点击，失败后可重试', async () => {
  for (const method of ['sendVerifyCode', 'sendSetupPasswordCode']) {
    let count = 0
    const send = async () => { count++; throw new Error('offline') }
    const page = checkout({ getMe: () => response({ phone: saved.receiverPhone }),
      sendPaymentSmsCode: send, sendPaymentPasswordSmsCode: send })
    await flush()
    await Promise.all([page[method](), page[method]()])
    assert.equal(count, 1)
    await page[method]()
    assert.equal(count, 2)
  }
})

test('旧结算页切换会员后不能发支付短信或给另一人设置密码', async () => {
  let id = 1
  let writes = 0
  const request = async () => { writes++; throw new Error('unexpected') }
  const page = checkout({ localStorage: { getItem: () => JSON.stringify({ id }) },
    getMe: () => response({ phone: saved.receiverPhone }), sendPaymentSmsCode: request,
    sendPaymentPasswordSmsCode: request, setPaymentPassword: request })
  await flush()
  id = 2
  await page.sendVerifyCode()
  await page.sendSetupPasswordCode()
  page.setupPasswordForm.value = { loginPassword: 'example', smsCode: '123456', newPassword: '654321' }
  page.setupPasswordConfirm.value = '654321'
  await page.setupPasswordAndPay()
  assert.equal(writes, 0)
  assert.match(page.setupPasswordError.value, /账号已切换/)
})
