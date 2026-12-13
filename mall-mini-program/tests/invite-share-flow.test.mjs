import { runMiniScript } from './helpers/run-mini-script.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import vm from 'node:vm'
import path from 'node:path'
import { readFileSync } from 'node:fs'

const source = (file) => readFileSync(new URL(`../${file}`, import.meta.url), 'utf8')
const deferred = () => { let resolve; const promise = new Promise((done) => { resolve = done }); return { promise, resolve } }
const settle = async () => { for (let i = 0; i < 20; i++) await Promise.resolve() }
const rights = (active = true) => ({ membershipActive: active, canInvite: active, inviteCode: active ? 'SEND1234' : null, canViewWallet: true, canViewPayoutRecords: true })
function harness({ handle, token = '', login } = {}) {
  const storage = new Map(), calls = [], menus = [], toasts = [], routes = [], cache = new Map()
  let time = 1000000
  if (token) storage.set('mall_mini_access_token', token)
  const wx = {
    getPrivacySetting: ({success}) => success({needAuthorization: false}),
    getStorageSync: (key) => storage.get(key), setStorageSync: (key, value) => storage.set(key, value), removeStorageSync: (key) => storage.delete(key),
    showToast: (value) => toasts.push(value.title), hideShareMenu: () => menus.push('hide'), showShareMenu: () => menus.push('show'),
    navigateTo: (value) => routes.push(value.url), redirectTo: (value) => routes.push(value.url), switchTab: (value) => routes.push(value.url),
    login: login || ((options) => options.success({ code: 'mock-login-code' }))
  }
  async function request(options) {
    calls.push(options)
    if (handle) { const result = handle(options); if (result !== undefined) return result }
    if (options.url === '/shop/business-config') return { invitationEnabled: 1 }
    if (options.url === '/shop/invite/bind') return 'ALREADY_BOUND'
    if (options.url.endsWith('/member-capabilities')) return rights()
    if (options.url.endsWith('/runtime')) return { enabled: true, phoneAuthorizationEnabled: true, privacyConsentVersion: load('config/runtime.js').PRIVACY_CONSENT_VERSION }
    if (options.url.includes('/inviter-preview/')) return { valid: true, nickname: options.url.endsWith('ABCD1234') ? '原邀请人' : '新邀请人' }
    if (options.url.endsWith('/auth/login')) return { accessToken: 'new-mock-session', member: { nickname: '测试账户' } }
    throw new Error(`Unexpected mock request: ${options.url}`)
  }
  function load(file) {
    if (file === 'utils/request.js') return request
    if (file === 'utils/theme.js') return { pageData: () => ({}), apply() {} }
    if (cache.has(file)) return cache.get(file).exports
    const module = { exports: {} }; cache.set(file, module)
    runMiniScript(source(file), { module, wx, Date: { now: () => time },
      require: (id) => load(path.posix.normalize(path.posix.join(path.posix.dirname(file), id + (id.endsWith('.js') ? '' : '.js')))) }, { filename: file })
    return module.exports
  }
  function page() {
    const flow = load('utils/login-flow.js')
    return { ...flow, data: { ...flow.data }, setData(patch) { Object.assign(this.data, patch) } }
  }
  return { load, page, calls, menus, toasts, routes, storage, advance: (ms) => { time += ms } }
}
function tapPhone(page) {
  page.beginPhoneAuthorization()
  return page.phoneLogin(phoneEvent)
}
const sharePage = () => ({ data: {}, setData(patch) { Object.assign(this.data, patch) } })
const phoneEvent = { detail: { errMsg: 'getPhoneNumber:ok', code: 'mock-approved-phone-code' } }

test('公开可分享页面统一先核对当前账号，再分享当前页面和本人邀请码', () => {
  for (const file of ['home', 'product', 'category', 'campaign', 'notices', 'legal', 'store-content', 'profile']) {
    const page = source(`pages/${file}/index.js`)
    assert.match(page, /share\.prepare\(this\)/, `${file} 必须准备分享身份`)
    assert.match(page, /share\.hide\(this\)/, `${file} 离页必须清理分享身份`)
    assert.match(page, /onShareAppMessage\(\)/, `${file} 必须显式分享`)
    assert.match(page, /share\.message\(this,/, `${file} 必须使用本人邀请码`)
  }
})

test('分享首页和商品只带后台确认的本人邀请码，不转发收到的他人归属', async () => {
  const h = harness({ token: 'sender' }), share = h.load('utils/share.js'), page = sharePage()
  // Even a pending invite left by an older version cannot become the outgoing inviter.
  h.load('utils/invite.js').setManualInvite('ABCD1234')
  await share.prepare(page)
  assert.equal(page.data.shareReady, true)
  assert.equal(share.message(page, '/pages/home/index', '商城').path, '/pages/home/index?inviteCode=SEND1234')
  assert.equal(share.message(page, '/pages/product/index?id=42', '商品').path, '/pages/product/index?id=42&inviteCode=SEND1234')
  assert.deepEqual(h.menus, ['hide', 'show'])
})

test('游客没有邀请码，普通账号即使没有推广资格也可分享本人邀请码', async () => {
  const guest = harness(), guestPage = sharePage(), guestShare = guest.load('utils/share.js')
  await guestShare.prepare(guestPage)
  assert.equal(guestShare.message(guestPage, '/pages/product/index?id=42', '商品').path, '/pages/product/index?id=42')
  const ordinary = harness({ token: 'ordinary', handle: ({ url }) => url.endsWith('/member-capabilities') ? { ...rights(), membershipActive: false } : undefined })
  const page = sharePage(), share = ordinary.load('utils/share.js')
  await share.prepare(page)
  assert.equal(share.message(page, '/pages/product/index?id=42', '商品').path, '/pages/product/index?id=42&inviteCode=SEND1234')
})

test('邀请关闭时旧分享码不阻断普通微信登录，也不会进入注册请求', async () => {
  const h = harness({ handle: ({ url }) => url === '/shop/business-config' ? { invitationEnabled: 0 } : undefined })
  const invite = h.load('utils/invite.js')
  invite.captureLaunchInvite({ query: { inviteCode: 'ABCD1234' } })
  const page = h.page(); await page.onLoad(); await settle()
  assert.equal(page.data.invitationEnabled, false)
  assert.equal(page.data.inviteExpanded, false)
  assert.equal(invite.getPendingInvite(), '')
  await tapPhone(page)
  const login = h.calls.find(({ url }) => url.endsWith('/auth/login'))
  assert.equal(login.data.inviteCode, undefined)
})

test('邀请开关关闭后重新开启，返回登录页可以重新填写并核对邀请人', async () => {
  let enabled = 0
  const h = harness({ handle: ({ url }) => url === '/shop/business-config' ? { invitationEnabled: enabled } : undefined })
  const page = h.page()
  await page.onLoad(); await settle()
  assert.equal(page.data.invitationEnabled, false)
  enabled = 1
  page.onShow(); await settle()
  assert.equal(page.data.invitationEnabled, true)
  page.toggleInvitation()
  page.invitationInput({ detail: { value: 'ABCD1234' } })
  await page.checkInvitation()
  assert.equal(page.data.inviterName, '原邀请人')
  assert.equal(page._verifiedInviteCode, 'ABCD1234')
})

test('返回登录页发现邀请已关闭时清除旧邀请码，普通注册不带旧邀请', async () => {
  let enabled = 1
  const h = harness({ handle: ({ url }) => url === '/shop/business-config' ? { invitationEnabled: enabled } : undefined })
  h.load('utils/invite.js').captureLaunchInvite({ query: { inviteCode: 'ABCD1234' } })
  const page = h.page()
  await page.onLoad(); await settle()
  assert.equal(page._verifiedInviteCode, 'ABCD1234')
  enabled = 0
  page.onShow(); await settle()
  assert.equal(page.data.invitationEnabled, false)
  assert.equal(page._verifiedInviteCode, '')
  assert.equal(page.data.inviteExpanded, false)
  await tapPhone(page)
  assert.equal(h.calls.find(({ url }) => url.endsWith('/auth/login')).data.inviteCode, undefined)
})

test('旧登录弹窗和旧请求的邀请开关响应不能覆盖新弹窗', async () => {
  for (const closeFirst of [false, true]) {
    const old = deferred()
    let calls = 0
    const h = harness({ handle: () => ++calls === 1 ? old.promise : { invitationEnabled: 1 } })
    const page = h.page()
    const stale = page.loadInvitationMode()
    if (closeFirst) { page.onUnload(); page._inactive = false }
    await page.loadInvitationMode()
    old.resolve({ invitationEnabled: 0 }); await stale
    assert.equal(page.data.invitationEnabled, true)
  }
})

test('邀请模式未变化时保留手填草稿，网络失败也不能擅自重新开启关闭态', async () => {
  let fail = false
  const h = harness({ handle: ({ url }) => url === '/shop/business-config'
    ? fail ? Promise.reject(new Error('offline')) : { invitationEnabled: 1 } : undefined })
  const page = h.page()
  await page.onLoad(); await settle()
  assert.equal(page.data.inviteExpanded, false)
  page.toggleInvitation()
  page.invitationInput({ detail: { value: 'DRAFT123' } })
  page.onShow(); await settle()
  assert.equal(page.data.inviteExpanded, true)
  assert.equal(page.data.inviteCode, 'DRAFT123')
  page.setData({ invitationEnabled: false })
  fail = true
  await page.loadInvitationMode()
  assert.equal(page.data.invitationEnabled, false)
})

test('邀请模式响应不能中途改写正在授权或提交的登录快照', async () => {
  for (const state of ['authorizingPhone', 'submitting']) {
    const late = deferred()
    const h = harness({ handle: () => late.promise }), page = h.page()
    const task = page.loadInvitationMode()
    page.setData({ [state]: true })
    late.resolve({ invitationEnabled: 0 }); await task
    assert.equal(page.data.invitationEnabled, true)
    const calls = h.calls.length
    await page.loadInvitationMode()
    assert.equal(h.calls.length, calls)
  }
})

test('换账号、页面隐藏和后台能力失败均不能复用上一人的邀请码', async () => {
  const h = harness({ token: 'sender' }), share = h.load('utils/share.js'), page = sharePage()
  await share.prepare(page)
  h.storage.set('mall_mini_access_token', 'another')
  assert.equal(share.message(page, '/pages/home/index', '商城').path, '/pages/home/index')
  assert.match(h.toasts[0], /身份已变化/)
  const late = deferred(), waiting = harness({ token: 'sender', handle: () => late.promise })
  const waitingShare = waiting.load('utils/share.js'), waitingPage = sharePage()
  const work = waitingShare.prepare(waitingPage)
  waitingShare.hide(waitingPage)
  late.resolve(rights()); await work
  assert.equal(waitingPage._shareState, null)
  assert.equal(waiting.menus.includes('show'), false)
  const failed = harness({ token: 'sender', handle: () => Promise.reject(new Error('offline')) })
  const failedPage = sharePage(); await failed.load('utils/share.js').prepare(failedPage)
  assert.equal(failedPage.data.shareReady, false)
  assert.match(failedPage.data.shareError, /重试/)
})

test('会员属性严格校验类型和邀请码；推广资格不是分享前提', async () => {
  const broken = harness({ token: 'member', handle: () => ({ ...rights(), membershipActive: 'true' }) })
  await assert.rejects(broken.load('utils/member-capabilities.js').load(), /信息不完整/)
  for (const data of [{ ...rights(), inviteCode: 'INVALID' }, { ...rights(), membershipActive: false, canInvite: false, inviteCode: null, balance: 900, inviterId: 1 }]) {
    const h = harness({ token: 'member', handle: () => data })
    assert.equal((await h.load('utils/member-capabilities.js').load()).canInvite, false)
  }
})

test('收到分享后核对公开邀请人，隐私状态就绪但邀请人未核对时不能授权登录', async () => {
  const late = deferred(), h = harness({ handle: ({ url }) => url.includes('/inviter-preview/') ? late.promise : undefined })
  h.load('utils/invite.js').captureLaunchInvite({ query: { inviteCode: 'ABCD1234' } })
  const page = h.page(); await page.onLoad()
  assert.equal(page.data.privacyState, 'ready')
  assert.equal(page.data.inviteBusy, true)
  await tapPhone(page)
  assert.equal(h.calls.some(({ url }) => url.endsWith('/auth/login')), false)
  late.resolve({ valid: true, nickname: '公开昵称' }); await settle()
  assert.equal(page.data.inviterName, '公开昵称')
  assert.equal(page.data.inviteReady, true)
  assert.equal(page._verifiedInviteCode, 'ABCD1234')
})

test('手填邀请码可核对与取消，直接调用登录使用核对后的固定快照', async () => {
  let wxLogin
  const h = harness({ login: (options) => { wxLogin = options } }), page = h.page()
  await page.onLoad(); page.toggleInvitation()
  page.invitationInput({ detail: { value: 'abcd1234' } }); await page.checkInvitation()
  assert.equal(h.load('utils/invite.js').getPendingInvite(), 'ABCD1234')
  assert.equal(page.data.inviterName, '原邀请人')
  const pending = tapPhone(page)
  h.load('utils/invite.js').captureLaunchInvite({ query: { inviteCode: 'EFGH5678' } })
  wxLogin.success({ code: 'mock-login-code' }); await pending
  const login = h.calls.find(({ url }) => url.endsWith('/auth/login'))
  assert.equal(login.data.inviteCode, 'ABCD1234')
  assert.equal(h.load('utils/invite.js').getPendingInvite(), '')
})

test('冲突邀请必须明确选新或保留；无效的旧邀请不阻止选择有效的新邀请', async () => {
  const h = harness({ handle: ({ url }) => url.endsWith('/ABCD1234') ? { valid: false } : undefined })
  const invite = h.load('utils/invite.js')
  invite.captureLaunchInvite({ query: { inviteCode: 'ABCD1234' } })
  invite.captureLaunchInvite({ query: { inviteCode: 'EFGH5678' } })
  const page = h.page(); await page.onLoad(); await settle()
  assert.equal(page.data.inviteConflict, true)
  assert.equal(page.invitationReady(), false)
  assert.equal(page.data.candidateValid, true)
  await page.chooseInvitation({ currentTarget: { dataset: { choice: 'new' } } })
  assert.equal(page._verifiedInviteCode, 'EFGH5678')
  assert.equal(page.invitationReady(), true)
})

test('无效候选不可选择，保留原邀请不产生静默改绑', async () => {
  const h = harness({ handle: ({ url }) => url.endsWith('/EFGH5678') ? { valid: false } : undefined })
  const invite = h.load('utils/invite.js')
  invite.captureLaunchInvite({ query: { inviteCode: 'ABCD1234' } }); invite.captureLaunchInvite({ query: { inviteCode: 'EFGH5678' } })
  const page = h.page(); await page.onLoad(); await settle()
  await page.chooseInvitation({ currentTarget: { dataset: { choice: 'new' } } })
  assert.equal(invite.getPendingInvite(), 'ABCD1234'); assert.equal(page.data.inviteConflict, true)
  await page.chooseInvitation({ currentTarget: { dataset: { choice: 'keep' } } })
  assert.equal(page.data.inviteConflict, false); assert.equal(page._verifiedInviteCode, 'ABCD1234')
})

test('异步核对期间清除邀请或关闭弹窗，晚到响应不能恢复旧归属', async () => {
  for (const action of ['clearInvitation', 'onUnload']) {
    const late = deferred(), h = harness({ handle: ({ url }) => url.includes('/inviter-preview/') ? late.promise : undefined })
    const page = h.page(); await page.onLoad()
    page.invitationInput({ detail: { value: 'ABCD1234' } })
    const work = page.checkInvitation(); page[action]()
    late.resolve({ valid: true, nickname: '晚到邀请人' }); await work
    assert.equal(h.load('utils/invite.js').getPendingInvite(), '')
    assert.equal(page._verifiedInviteCode, '')
  }
})

test('弹窗打开期间归属到期或变化，必须重新核对，不发送旧邀请码', async () => {
  const h = harness(), invite = h.load('utils/invite.js')
  invite.captureLaunchInvite({ query: { inviteCode: 'ABCD1234' } })
  const page = h.page(); await page.onLoad(); await settle()
  h.advance(25 * 3600000)
  await tapPhone(page)
  assert.equal(h.calls.some(({ url }) => url.endsWith('/auth/login')), false)
  assert.equal(page.data.inviteCode, '')
  assert.equal(page._verifiedInviteCode, '')
  assert.equal(page.data.inviteReady, false)
  assert.match(page.data.inviteError, /过期/)
  await tapPhone(page)
  assert.equal(h.calls.some(({ url }) => url.endsWith('/auth/login')), false)
  page.clearInvitation()
  assert.equal(page.data.inviteReady, true)
})

test('新注册默认商城首页，已有账号保留原任务；返回账号登录不提交新的邀请', async () => {
  for (const newMember of [false, true]) {
    const h = harness({ handle: ({ url }) => url.endsWith('/auth/login') ? { accessToken: 'mock-session', newMember } : undefined })
    h.load('utils/invite.js').captureLaunchInvite({ query: { inviteCode: 'ABCD1234' } })
    const page = h.page(); await page.onLoad({ redirect: encodeURIComponent('/pages/address/index') }); await settle()
    if (newMember) await tapPhone(page)
    else await page.returningLogin()
    const submitted = h.calls.find(({ url }) => url.endsWith('/auth/login')).data
    assert.equal(submitted.inviteCode, newMember ? 'ABCD1234' : undefined)
    assert.equal(h.routes.at(-1), newMember ? '/pages/home/index' : '/pages/address/index')
    assert.equal(h.load('utils/invite.js').getPendingInvite(), '')
  }
})

test('退出账号清理归属缓存；拒绝手机号不注册、不消费邀请码', async () => {
  const h = harness(), invite = h.load('utils/invite.js'), page = h.page()
  invite.captureLaunchInvite({ query: { inviteCode: 'ABCD1234' } })
  await page.onLoad(); await settle()
  page.beginPhoneAuthorization()
  await page.phoneLogin({ detail: { errMsg: 'getPhoneNumber:fail user deny' } })
  assert.equal(invite.getPendingInvite(), 'ABCD1234')
  assert.equal(h.calls.some(({ url }) => url.endsWith('/auth/login')), false)
  h.load('utils/session.js').clearSession()
  assert.equal(invite.getPendingInvite(), '')
})

test('微信凭证或登录响应等待期间换账号，不发旧注册请求也不覆盖新会话', async () => {
  let callback
  const h = harness({ login: (options) => { callback = options } })
  const first = h.load('utils/auth.js').login({ phoneCode: 'mock-phone', inviteCode: 'ABCD1234', invitationEnabled: true, privacyAgreed: true, privacyConsentVersion: 'MINI_PROGRAM_PRIVACY_V1' })
  h.storage.set('mall_mini_access_token', 'another-session')
  callback.success({ code: 'mock-code' })
  await assert.rejects(first, /登录状态已变化/)
  assert.equal(h.calls.length, 0)
  const late = deferred(), waiting = harness({ handle: () => late.promise })
  const second = waiting.load('utils/auth.js').login({ phoneCode: 'mock-phone', inviteCode: 'ABCD1234', invitationEnabled: true, privacyAgreed: true, privacyConsentVersion: 'MINI_PROGRAM_PRIVACY_V1' })
  await settle()
  waiting.storage.set('mall_mini_access_token', 'another-session')
  late.resolve({ accessToken: 'stale-session' })
  await assert.rejects(second, /登录状态已变化/)
  assert.equal(waiting.load('utils/session.js').getToken(), 'another-session')
})

test('邀请补充说明明确暂存时限、选择和分享范围，不覆盖客户自己的政策', () => {
  const legal = harness().load('utils/legal.js')
  assert.match(legal.miniPrivacy, /最长24小时/)
  assert.match(legal.miniPrivacy, /不会自动替换/)
  assert.match(legal.miniPrivacy, /分享不包含手机号、登录凭据或团队明细/)
  assert.equal(legal.content('privacy', { privacyPolicy: '客户政策' }), '客户政策')
})

test('畸形分享不能静默转为无邀请注册，也不能覆盖已核对的有效邀请', async () => {
  const h = harness(), invite = h.load('utils/invite.js')
  invite.captureLaunchInvite({ query: { inviteCode: 'BAD-CODE' } })
  const page = h.page(); await page.onLoad()
  assert.match(page.data.inviteError, /格式不正确/)
  await tapPhone(page)
  assert.equal(h.calls.some(({ url }) => url.endsWith('/auth/login')), false)
  page.clearInvitation(); assert.equal(page.invitationReady(), true)
  invite.captureLaunchInvite({ query: { inviteCode: 'ABCD1234' } })
  invite.captureLaunchInvite({ query: { scene: '%broken' } })
  await page.syncInvitation(true)
  assert.equal(page.data.inviteConflict, true)
  assert.equal(page.data.candidateValid, false)
  await page.chooseInvitation({ currentTarget: { dataset: { choice: 'new' } } })
  assert.equal(invite.getPendingInvite(), 'ABCD1234')
  await page.chooseInvitation({ currentTarget: { dataset: { choice: 'keep' } } })
  assert.equal(page.invitationReady(), true)
})


test('有效分享隐藏来源，等待核对不提交；授权成功提交本人选中的邀请，新旧账号均沿用后端结果', async () => {
  for (const newMember of [false, true]) {
    const preview = deferred()
    const h = harness({ handle: ({ url }) => url.includes('/inviter-preview/') ? preview.promise
      : url.endsWith('/auth/login') ? { accessToken: 'authenticated', newMember } : undefined })
    h.load('utils/invite.js').captureLaunchInvite({ query: { inviteCode: 'ABCD1234' } })
    const page = h.page(); await page.onLoad()
    assert.equal(page.data.inviteExpanded, false); assert.equal(page.data.inviteBusy, true)
    await tapPhone(page)
    assert.equal(h.calls.some(call => call.url.endsWith('/auth/login')), false)
    preview.resolve({ valid: true, nickname: '原邀请人' }); await settle()
    assert.equal(page.data.inviteExpanded, false); assert.equal(page.data.inviteReady, true)
    await tapPhone(page)
    const sent = h.calls.find(call => call.url.endsWith('/auth/login')).data
    assert.equal(sent.inviteCode, 'ABCD1234'); assert.equal(sent.phoneCode, phoneEvent.detail.code)
    assert.equal(h.load('utils/invite.js').getPendingInvite(), '')
  }
})

test('格式错误、过期和核对失败自动展开，明确取消后可无邀请码继续', async () => {
  for (const kind of ['malformed', 'expired', 'invalid', 'offline']) {
    const h = harness({ handle: ({ url }) => url.includes('/inviter-preview/') && kind === 'invalid' ? { valid: false }
      : url.includes('/inviter-preview/') && kind === 'offline' ? Promise.reject(Error('核对失败')) : undefined })
    const invite = h.load('utils/invite.js')
    invite.captureLaunchInvite({ query: { inviteCode: kind === 'malformed' ? 'BAD' : 'ABCD1234' } })
    if (kind === 'expired') h.advance(25 * 3600000)
    const page = h.page(); await page.onLoad(); await settle()
    assert.equal(page.data.inviteExpanded, true, kind)
    await tapPhone(page); assert.equal(h.calls.some(call => call.url.endsWith('/auth/login')), false)
    page.clearInvitation(); assert.equal(page.data.inviteExpanded, false); assert.equal(page.invitationReady(), true)
    await tapPhone(page)
    assert.equal(h.calls.find(call => call.url.endsWith('/auth/login')).data.inviteCode, undefined)
  }
})

test('冲突保持可见且不登录，选保留或新邀请后收起并准确提交，不存在隐藏冲突死锁', async () => {
  for (const choice of ['keep', 'new']) {
    const h = harness(), invite = h.load('utils/invite.js')
    invite.captureLaunchInvite({ query: { inviteCode: 'ABCD1234' } }); invite.captureLaunchInvite({ query: { inviteCode: 'EFGH5678' } })
    const page = h.page(); await page.onLoad(); await settle()
    assert.equal(page.data.inviteExpanded, true)
    await tapPhone(page); assert.equal(h.calls.some(call => call.url.endsWith('/auth/login')), false)
    await page.chooseInvitation({ currentTarget: { dataset: { choice } } })
    assert.equal(page.data.inviteConflict, false); assert.equal(page.data.inviteExpanded, false)
    await tapPhone(page)
    assert.equal(h.calls.find(call => call.url.endsWith('/auth/login')).data.inviteCode, choice === 'keep' ? 'ABCD1234' : 'EFGH5678')
  }
})

test('错误来源允许更正，空草稿可取消，有效新来源核对后隐藏；授权期间不能更换或清除', async () => {
  const h = harness({ handle: ({ url }) => url.endsWith('/ABCD1234') ? { valid: false } : undefined })
  h.load('utils/invite.js').captureLaunchInvite({ query: { inviteCode: 'ABCD1234' } })
  const page = h.page(); await page.onLoad(); await settle()
  page.editInvitation(); assert.equal(page.data.inviteExpanded, true); assert.equal(page.data.inviteFromLink, false)
  assert.equal(page.data.inviteCode, ''); page.clearInvitation(); assert.equal(page.data.inviteExpanded, false)
  page.editInvitation(); page.invitationInput({ detail: { value: 'EFGH5678' } }); await page.checkInvitation()
  assert.equal(page.data.inviteExpanded, false); assert.equal(page._verifiedInviteCode, 'EFGH5678')
  page.beginPhoneAuthorization()
  page.editInvitation(); page.clearInvitation()
  assert.equal(page._verifiedInviteCode, 'EFGH5678')
  await page.phoneLogin(phoneEvent)
  assert.equal(h.calls.find(call => call.url.endsWith('/auth/login')).data.inviteCode, 'EFGH5678')
})

test('预核对成功但登录被服务器拒绝时展开来源，取消后可重试且不重复注册请求', async () => {
  let attempts = 0
  const h = harness({ handle: ({ url }) => url.endsWith('/auth/login') && ++attempts === 1 ? Promise.reject(Error('邀请码已不可用')) : undefined })
  h.load('utils/invite.js').captureLaunchInvite({ query: { inviteCode: 'ABCD1234' } })
  const page = h.page(); await page.onLoad(); await settle()
  assert.equal(page.data.inviteExpanded, false)
  await tapPhone(page)
  assert.equal(page.data.inviteExpanded, true); assert.equal(page.data.showLoginHelp, true)
  assert.equal(h.routes.length, 0)
  page.clearInvitation(); await tapPhone(page)
  assert.equal(attempts, 2)
  assert.equal(h.calls.filter(call => call.url.endsWith('/auth/login'))[1].data.inviteCode, undefined)
})

test('关闭邀请时晚到的失败核对不能恢复错误区，普通模式登录不携带邀请', async () => {
  let enabled = 1
  const preview = deferred(), h = harness({ handle: ({ url }) => url.includes('/inviter-preview/') ? preview.promise
    : url === '/shop/business-config' ? { invitationEnabled: enabled } : undefined })
  h.load('utils/invite.js').captureLaunchInvite({ query: { inviteCode: 'ABCD1234' } })
  const page = h.page(); await page.onLoad(); enabled = 0; await page.loadInvitationMode()
  preview.resolve({ valid: false }); await settle()
  assert.equal(page.data.invitationEnabled, false); assert.equal(page.data.inviteExpanded, false)
  assert.equal(page.data.inviteError, ''); assert.equal(page.data.inviteReady, true)
  await tapPhone(page)
  assert.equal(h.calls.find(call => call.url.endsWith('/auth/login')).data.inviteCode, undefined)
})

test('邀请开关响应前不查旧码、不拉起手机号，关闭后即使登录期间又收到分享也不提交或绑定', async () => {
  const mode = deferred()
  let wxLogin
  const h = harness({ handle: ({url}) => url === '/shop/business-config' ? mode.promise : undefined,
    login: options => { wxLogin = options } })
  const invite = h.load('utils/invite.js')
  invite.captureLaunchInvite({ query: { inviteCode: 'ABCD1234' } })
  const page = h.page(), opening = page.onLoad()
  await settle()
  await tapPhone(page)
  assert.equal(page.data.authorizingPhone, false)
  assert.equal(wxLogin, undefined)
  mode.resolve({ invitationEnabled: 0 })
  await opening
  assert.equal(page.data.invitationEnabled, false)
  assert.equal(invite.getPendingInvite(), '')
  const login = tapPhone(page)
  invite.captureLaunchInvite({ query: { inviteCode: 'EFGH5678' } })
  wxLogin.success({ code: 'mock' })
  await login
  const submitted = h.calls.find(c => c.url.endsWith('/auth/login')).data
  assert.equal(submitted.inviteCode, undefined)
  assert.equal(submitted.privacyAgreed, true)
  assert.equal(h.calls.some(c => /inviter-preview|invite\/bind/.test(c.url)), false)
})

test('开关状态不明确时不消费分享，重新检查成功后只提交已核对的邀请码', async () => {
  let result = {}
  const h = harness({handle: ({ url }) => url === '/shop/business-config' ? result : undefined})
  const invite = h.load('utils/invite.js')
  invite.captureLaunchInvite({ query: { inviteCode: 'ABCD1234' } })
  const page = h.page()
  await page.onLoad()
  await tapPhone(page)
  assert.equal(page.data.enabled, false)
  assert.equal(h.calls.some(c => /inviter-preview|auth\/login/.test(c.url)), false)
  assert.equal(invite.getPendingInvite(), 'ABCD1234')
  result = { invitationEnabled: 1 }
  await page.loadRuntime(); await settle()
  await tapPhone(page)
  assert.equal(h.calls.find(c => c.url.endsWith('/auth/login')).data.inviteCode, 'ABCD1234')
})

test('微信登录缺少商城协议确认或版本时不调用微信，也不发起登录和邀请绑定', async () => {
  let wxLogins = 0
  const h = harness({ login: options => { wxLogins++; options.success({ code: 'mock' }) } })
  const auth = h.load('utils/auth.js')
  const privacyConsentVersion = h.load('config/runtime.js').PRIVACY_CONSENT_VERSION
  for (const consent of [{ privacyConsentVersion }, { privacyAgreed: false, privacyConsentVersion }, { privacyAgreed: true }]) {
    await assert.rejects(auth.login({ phoneCode: 'mock', inviteCode: 'ABCD1234', invitationEnabled: true, ...consent }), /请先确认商城协议/)
  }
  assert.equal(wxLogins, 0)
  assert.equal(h.calls.length, 0)
})
