import { runMiniScript } from './helpers/run-mini-script.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import vm from 'node:vm'
import { readFileSync } from 'node:fs'

const source = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8')
const ready = { enabled: true, phoneAuthorizationEnabled: true, privacyConsentVersion: 'MINI_PROGRAM_PRIVACY_V1' }

test('微信授权回调早于页面恢复：先等原生界面返回，再关闭登录层并且只继续一次', async () => {
  const h=harness();await h.panel.open('/pages/address/index')
  h.panel.beginPhoneAuthorization();assert.equal(h.panel.data.authorizingPhone,true)
  h.component.pageLifetimes.hide.call(h.panel)
  await h.panel.phoneLogin({detail:{errMsg:'getPhoneNumber:ok',code:'mock-valid-phone-code'}})
  assert.equal(h.events.length,0);assert.equal(h.panel.data.visible,true)
  h.component.pageLifetimes.show.call(h.panel);assert.equal(h.events.length,1);assert.equal(h.panel.data.visible,false);assert.equal(h.events[0].detail.redirect,'/pages/address/index')
  h.component.pageLifetimes.show.call(h.panel);assert.equal(h.events.length,1)
})
test('原生短信窗口尚未返回凭证时绝不伪造登录；返回不能重载配置或替换授权按钮', async () => {
  let checks=0;const h=harness({runtime:async()=>{checks++;return ready}});await h.panel.open('');h.panel.beginPhoneAuthorization()
  h.component.pageLifetimes.hide.call(h.panel);h.component.pageLifetimes.show.call(h.panel)
  assert.equal(checks,1);assert.equal(h.calls.length,0);assert.equal(h.events.length,0);assert.equal(h.panel.data.visible,true);assert.equal(h.panel.data.phoneEnabled,true)
  await h.panel.phoneLogin({detail:{errMsg:'getPhoneNumber:fail cancel'}});assert.equal(h.panel.data.authorizingPhone,false);assert.equal(h.calls.length,0)
})
function harness({ runtime = async () => ready, login, token = '', saveNickname, upload } = {}) {
  const events = [], calls = [], routes = [], writes = [], released = []
  let member = {id:'1'}
  const session = { getToken: () => token, getMember: () => member }
  const deps = {
    './auth': { runtime, login: async (data) => { calls.push(data); const result = login ? await login(data) : { accessToken: 'test-session' }; if (result.accessToken) token = result.accessToken; return result } },
    './session': session, './login-invitation': { data: { inviteReady: true }, methods: {
      syncInvitation() { this.setData({ inviteCode: 'ABCD1234' }) }, loadInvitationMode() { return true }, invitationReady: () => true } },
    '../config/runtime': { PRIVACY_CONSENT_VERSION: ready.privacyConsentVersion },
    './theme': { pageData: () => ({}), apply() {} }
  }
  const context = { module: { exports: {} }, require: (id) => { assert.ok(deps[id], id); return deps[id] },
    wx: { getPrivacySetting: ({ success }) => success({ needAuthorization: false }), showToast() {}, navigateTo: (value) => routes.push(value) } }
  runMiniScript(source('utils/login-flow.js'), context)
  const profileContext = { module: {exports:{}}, require: id => ({
    './session':session, './privacy':{requireConsent:async()=>{}},
    './member-avatar':{release:path=>{if(path)released.push(path)},upload:async path=>{writes.push({path}); return upload ? upload(path) : '/api/shop/media/member-avatar/1/avatar.jpg'}},
    './request':async options=>{writes.push(options);return saveNickname ? saveNickname(options) : {nickname:options.data.nickname}}
  })[id], wx:{setStorageSync:(key,value)=>{member=value}} }
  runMiniScript(source('utils/registration-profile.js'),profileContext)
  let component
  runMiniScript(source('components/login-sheet/index.js'), {
    require: (id) => id === '../../utils/login-flow' ? context.module.exports : id === '../../utils/registration-profile' ? profileContext.module.exports : session,
    Component: (value) => { component = value }
  })
  const panel = { ...component.methods, data: { ...component.data }, properties: { presentation: 'sheet' },
    setData(patch, callback) { Object.assign(this.data, patch); callback?.() }, triggerEvent(name, detail) { events.push({ name, detail }) } }
  return { panel, component, events, calls, routes, writes, released, token:value=>{token=value}, member:()=>member }
}

async function newRegistration(h) {
  await h.panel.open('/pages/product/index?id=1'); h.panel.beginPhoneAuthorization()
  await h.panel.phoneLogin({detail:{errMsg:'getPhoneNumber:ok',code:'test-code'}})
}
const newLogin=async()=>({accessToken:'new-session',newMember:true})
test('首次手机号注册先展示可选资料；跳过不上传、不改资料，老用户不弹填写',async()=>{
  const h=harness({login:newLogin});await newRegistration(h)
  assert.equal(h.panel.data.profileStep,true);assert.equal(h.panel.data.profileStarted,false);assert.equal(h.events.length,0)
  h.panel.skipProfile();assert.equal(h.writes.length,0);assert.equal(h.events.length,1)
  assert.equal(h.events[0].detail.redirect,'/pages/home/index')
  const old=harness();await newRegistration(old);assert.equal(old.panel.data.profileStep,false);assert.equal(old.events.length,1)
})
test('原生头像和昵称仅主动选择后保存一次，完成后直接进入且不弹成功框',async()=>{
  const h=harness({login:newLogin});await newRegistration(h)
  h.panel.chooseProfileAvatar({detail:{avatarUrl:'wxfile://selected'}})
  assert.equal(h.panel.data.profileStarted,true);assert.equal(h.panel.data.profileNicknameFocus,true)
  h.component.pageLifetimes.hide.call(h.panel);h.component.pageLifetimes.show.call(h.panel)
  assert.equal(h.panel.data.profileStep,true);assert.equal(h.writes.length,0)
  await h.panel.saveProfile({detail:{value:{nickname:'微信昵称'}}})
  assert.equal(h.writes.length,2);assert.equal(h.member().nickname,'微信昵称');assert.ok(h.member().avatarUrl)
  assert.equal(h.events.length,1);assert.ok(h.released.includes('wxfile://selected'))
})
test('昵称已保存但头像失败时保留选择，重试不重复改昵称',async()=>{
  let fail=true
  const h=harness({login:newLogin,upload:async()=>{if(fail)throw new Error('上传失败');return '/api/shop/media/member-avatar/1/avatar.jpg'}})
  await newRegistration(h);h.panel.chooseProfileAvatar({detail:{avatarUrl:'wxfile://selected'}})
  const event={detail:{value:{nickname:'微信昵称'}}};await h.panel.saveProfile(event)
  assert.match(h.panel.data.profileError,/昵称已保存/);assert.equal(h.events.length,0)
  fail=false;await h.panel.saveProfile(event)
  assert.equal(h.writes.filter(item=>item.url).length,1);assert.equal(h.events.length,1)
})
test('资料提交期间不能重复提交或跳过，换号和卸载后不回写新账号',async()=>{
  for(const leave of [h=>h.token('other'),h=>h.component.lifetimes.detached.call(h.panel)]) {
    let resolve
    const h=harness({login:newLogin,saveNickname:()=>new Promise(done=>{resolve=done})});await newRegistration(h)
    const event={detail:{value:{nickname:'微信昵称'}}};const pending=h.panel.saveProfile(event)
    await new Promise(done=>setImmediate(done));h.panel.skipProfile();await h.panel.saveProfile(event)
    assert.equal(h.writes.length,1);leave(h);resolve({nickname:'微信昵称'});await pending
    assert.equal(h.events.length,0);assert.equal(h.member().nickname,undefined)
    assert.equal(h.panel.data.profileSaving,false,'换号后释放忙碌状态，用户仍可关闭资料步骤')
  }
})
test('昵称原生表单清空后不保存旧输入，资料选择保持可选',async()=>{
  const h=harness({login:newLogin});await newRegistration(h)
  h.panel.profileNicknameInput({detail:{value:'旧昵称'}})
  await h.panel.saveProfile({detail:{value:{nickname:''}}})
  assert.equal(h.writes.length,0);assert.equal(h.events.length,1)
  const view=source('components/login-sheet/index.wxml')
  assert.match(view,/open-type="chooseAvatar"/);assert.match(view,/name="nickname" type="nickname"/)
  assert.match(view,/使用微信头像和昵称/);assert.match(view,/暂不设置/)
})

test('登录弹窗只在主动打开时读取配置，默认不发起手机号授权且带上原始目标和扫码邀请', async () => {
  let checks = 0
  const h = harness({ runtime: async () => { checks++; return ready } })
  assert.equal(checks, 0)
  await h.panel.open('/pages/orders/index?tab=pending-payment')
  assert.equal(h.panel.data.visible, true)
  assert.equal(h.panel.data.authorizingPhone, false)
  assert.equal(h.panel.data.contextHint, '查看待支付订单')
  assert.equal(h.panel.data.inviteCode, 'ABCD1234')
  assert.equal(checks, 1)
  assert.equal(h.calls.length, 0)
})

test('关闭弹窗不导航不授权，迟到的配置和手机号事件不能重新开启登录', async () => {
  let resolve
  const h = harness({ runtime: () => new Promise((done) => { resolve = done }) })
  const pending = h.panel.open('/pages/address/index')
  h.panel.close()
  resolve(ready); await pending
  await h.panel.phoneLogin({ detail: { errMsg: 'getPhoneNumber:ok', code: 'late-code' } })
  assert.equal(h.panel.data.visible, false)
  assert.equal(h.panel.data.enabled, false)
  assert.equal(h.panel.data.authorizingPhone, false)
  assert.equal(h.calls.length, 0)
  assert.equal(h.routes.length, 0)
  assert.deepEqual(h.events.map((item) => item.name), ['close'])
})

test('未主动点击不发请求，授权成功只通知原任务且不暴露会话；重新打开需要再次点击', async () => {
  const h = harness()
  await h.panel.open('/pages/address/index')
  await h.panel.phoneLogin({ detail: { errMsg: 'getPhoneNumber:ok', code: 'before-consent' } })
  assert.equal(h.calls.length, 0)
  h.panel.beginPhoneAuthorization()
  await h.panel.phoneLogin({ detail: { errMsg: 'getPhoneNumber:ok', code: 'approved-code' } })
  assert.equal(h.calls.length, 1)
  assert.equal(h.calls[0].privacyConsentVersion, ready.privacyConsentVersion)
  assert.equal(h.panel.data.visible, false)
  assert.deepEqual(JSON.parse(JSON.stringify(h.events)), [{ name: 'success', detail: { redirect: '/pages/address/index' } }])
  await h.panel.open('')
  assert.equal(h.panel.data.authorizingPhone, false)
  await h.panel.phoneLogin({ detail: { errMsg: 'getPhoneNumber:ok', code: 'late-previous-phone' } })
  assert.equal(h.calls.length, 1)
})

test('提交中不能重复提交或关闭；没有真实会话的响应不报告成功', async () => {
  let resolve
  const h = harness({ login: () => new Promise((done) => { resolve = done }) })
  await h.panel.open(''); h.panel.beginPhoneAuthorization()
  const pending = h.panel.phoneLogin({ detail: { errMsg: 'getPhoneNumber:ok', code: 'test-code' } })
  h.panel.close()
  await h.panel.phoneLogin({ detail: { errMsg: 'getPhoneNumber:ok', code: 'double-code' } })
  assert.equal(h.panel.data.visible, true)
  assert.equal(h.calls.length, 1)
  resolve({}); await pending
  assert.equal(h.events.length, 0)
  assert.match(h.panel.data.error, /登录.*重试/)
  const previous = harness({ token: 'previous-session', login: async () => ({}) })
  await previous.panel.open('')
  await previous.panel.returningLogin()
  assert.equal(previous.events.length, 0, '旧会话仍存在也不能把本次不完整登录响应当成成功')
})

test('手机号拒绝留在弹窗内，可重试；查看协议不触发手机号登录', async () => {
  const h = harness()
  await h.panel.open(''); h.panel.beginPhoneAuthorization()
  await h.panel.phoneLogin({ detail: { errMsg: 'getPhoneNumber:fail user deny' } })
  assert.equal(h.panel.data.visible, true)
  assert.match(h.panel.data.loginNotice, /取消/)
  h.panel.openPrivacy(); h.panel.openAgreement()
  assert.equal(h.calls.length, 0)
  assert.equal(h.panel.data.authorizingPhone, false)
  assert.deepEqual(h.routes.map((item) => item.url), ['/pages/legal/index?type=privacy', '/pages/legal/index?type=agreement'])
})

test('已关联老账号在拒绝手机号后仍能主动走原微信登录，不额外提交手机号凭证', async () => {
  const h = harness()
  await h.panel.open(''); h.panel.beginPhoneAuthorization()
  await h.panel.phoneLogin({ detail: { errMsg: 'getPhoneNumber:fail user deny' } })
  assert.equal(h.panel.data.showLoginHelp, true)
  assert.equal(h.calls.length, 0)
  await h.panel.returningLogin()
  assert.equal(h.calls.length, 1)
  assert.equal(h.calls[0].phoneCode, '')
  assert.equal(h.events[0].name, 'success')
})

test('原登录路由复用同一表单，保留结算深链且关闭可返回原页', () => {
  const opened = [], completed = [], routes = []
  let page
  const flow = { finish() { completed.push(this.redirect) } }
  runMiniScript(source('pages/login/index.js'), {
    Page: (value) => { page = value }, require: () => flow,
    wx: { navigateBack: (options) => routes.push(options), switchTab: (options) => routes.push(options) }
  })
  page.selectComponent = () => ({ open: (redirect) => opened.push(redirect) })
  const target = '/pages/checkout/index?source=buy-now'
  page.onLoad({ redirect: encodeURIComponent(target) }); page.onReady()
  assert.deepEqual(opened, [target])
  page.authorized({ detail: { redirect: target } })
  assert.deepEqual(completed, [target])
  page.close(); assert.equal(typeof routes[0].fail, 'function')
  routes[0].fail(); assert.equal(routes[1].url, '/pages/profile/index')
  page.onLoad({ redirect: '%broken' }); page.onReady()
  assert.equal(opened[1], '')
})

test('弹窗卸载后迟到登录不发成功事件，协议页返回不代用户发起登录', async () => {
  let resolve
  const h = harness({ login: () => new Promise((done) => { resolve = done }) })
  await h.panel.open('')
  h.component.pageLifetimes.show.call(h.panel)
  await new Promise(resolve => setImmediate(resolve))
  assert.equal(h.panel.data.authorizingPhone, false)
  h.panel.beginPhoneAuthorization()
  const pending = h.panel.phoneLogin({ detail: { errMsg: 'getPhoneNumber:ok', code: 'test-code' } })
  h.component.lifetimes.detached.call(h.panel)
  resolve({ accessToken: 'late-session' }); await pending
  assert.equal(h.events.length, 0)
})

test('个人中心采用整行账号入口和独立隐私组件，弹窗按微信隐私状态展示登录动作并保留协议入口', () => {
  const view = source('pages/profile/index.wxml')
  assert.match(view, /<button[^>]*class="profile-header[^"]*"[^>]*bindtap="accountEntry"/)
  assert.doesNotMatch(view, /login-small|还未登录/)
  assert.match(view, /MEMBER LEVEL/)
  assert.match(view, /商城账号登录/)
  assert.match(view, /<login-sheet id="login-sheet"/)
  assert.match(view, /<privacy-consent id="privacy-consent"/)
  const panel = source('components/login-sheet/index.wxml')
  assert.doesNotMatch(panel, /<checkbox\b|agreementChange|requireAgreement/)
  assert.match(panel, /privacyState === 'required'/)
  assert.match(panel, /bindtap="openPrivacyContract"/)
  assert.match(panel, /bindtap="refreshPrivacy"/)
  assert.match(panel, /open-type="agreePrivacyAuthorization"[^>]*bindagreeprivacyauthorization="privacyAgreed"/)
  assert.match(panel, /privacyState === 'ready'/)
  assert.match(panel, /wx:if="\{\{inviteReady && !inviteBusy && !inviteConflict\}\}"[^>]*open-type="getPhoneNumber"[^>]*bindtap="beginPhoneAuthorization"[^>]*bindgetphonenumber="phoneLogin"/)
  assert.match(panel, /bindtap="openAgreement"/)
  assert.match(panel, /bindtap="openPrivacy"/)
  assert.match(panel, /role="dialog"/)
  assert.doesNotMatch(panel, /中国移动|登录其他账号|首次使用.*注册/)
  assert.match(source('custom-tab-bar/index.wxml'), /wx:if="\{\{!hidden\}\}"/)
  assert.match(source('components/login-sheet/index.wxss'), /\.login-panel \.login-button\s*\{[^}]*width: 100%/)
  assert.match(source('components/login-sheet/index.wxss'), /\.login-panel \.login-button\.is-disabled\s*\{[^}]*background: #eef0f3/)
  assert.doesNotMatch(source('components/login-sheet/index.wxss'), /\[disabled\]/)
  assert.match(source('components/login-sheet/index.wxml'), /class="login-button[^"\n]*is-disabled/)
  assert.match(panel, /微信一键登录/)
  assert.doesNotMatch(panel, /微信快捷登录|微信手机号一键登录/)
  assert.match(panel, /授权手机号，首次登录自动创建账号/)
  assert.match(panel, /wx:if="\{\{presentation === 'page'\}\}" class="login-brand"/)
  assert.doesNotMatch(panel, /wx:if="\{\{presentation === 'page'\}\}" class="login-logo"/)
  assert.match(panel, /账号登录/)
  assert.doesNotMatch(panel, /查看邀请码|收起邀请码|alternative-divider/)
  assert.match(panel, /其他登录方式/)
  assert.doesNotMatch(panel, /好物与服务，从这里开始|其他方式登录 \/ 注册/)
})


test('其他登录方式只在失败或服务不可用时出现，仍进入原账号表单并保留原任务', async () => {
  const view = source('components/login-sheet/index.wxml')
  const condition = view.match(/<view wx:if="\{\{([^}]+)\}\}" class="login-alternatives">/)[1]
  const visible = data => vm.runInNewContext(condition, data)
  const h = harness(); await h.panel.open('/pages/checkout/index?source=buy-now')
  assert.equal(visible(h.panel.data), false)
  h.panel.beginPhoneAuthorization()
  await h.panel.phoneLogin({ detail: { errMsg: 'getPhoneNumber:fail user deny' } })
  assert.equal(visible(h.panel.data), true)
  h.panel.openAccountLogin()
  assert.equal(h.panel.data.visible, false)
  assert.equal(h.routes[0].url, '/pages/account-login/index?redirect=%2Fpages%2Fcheckout%2Findex%3Fsource%3Dbuy-now')
  assert.deepEqual(h.events.map(event => event.name), ['close'])
  for (const runtime of [async () => ({ ...ready, phoneAuthorizationEnabled: false }), async () => ({ enabled: false }), async () => { throw Error('offline') }]) {
    const unavailable = harness({ runtime }); await unavailable.panel.open('')
    assert.equal(visible(unavailable.panel.data), true)
    unavailable.panel.openAccountLogin(); assert.equal(unavailable.routes.length, 1)
    assert.equal(unavailable.calls.length, 0)
  }
  const retry = harness(); await retry.panel.open(''); retry.panel.beginPhoneAuthorization()
  await retry.panel.phoneLogin({ detail: { errMsg: 'getPhoneNumber:fail not support' } })
  assert.equal(visible(retry.panel.data), true)
  retry.panel.beginPhoneAuthorization(); retry.panel.openAccountLogin(); assert.equal(retry.routes.length, 0)
  await retry.panel.phoneLogin({ detail: { errMsg: 'getPhoneNumber:ok', code: 'retry' } })
  assert.equal(retry.calls.length, 1); assert.equal(retry.events[0].name, 'success')
})
