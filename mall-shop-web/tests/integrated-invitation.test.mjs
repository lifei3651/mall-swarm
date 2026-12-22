import test from 'node:test'
import assert from 'node:assert/strict'
import vm from 'node:vm'
import { readFileSync } from 'node:fs'
import { setImmediate as flush } from 'node:timers/promises'
import { computed, nextTick, ref, watch } from 'vue'
import { validateLoginAccount } from '../src/utils/loginAccount.js'
import { isValidMainlandPhone } from '../src/utils/phone.js'

const view = readFileSync(new URL('../src/views/LoginView.vue', import.meta.url), 'utf8')
const setup = view.match(/<script setup>([\s\S]*?)<\/script>/)[1].replace(/^import .*\n/gm, '')

async function registration({ query = {}, config, valid = true, draft = '' }) {
  const previews = [], submissions = []
  let mount
  const registerForm = ref({ inviteCode: draft, username: 'testUser', phone: '13' + '0'.repeat(9), password: 'x'.repeat(8), smsCode: '0'.repeat(6) })
  const context = {
    computed, ref, watch, nextTick, isValidMainlandPhone, validateLoginAccount, isTeamSurface: false,
    inject: () => null, currentBrandLogo: () => '', onBeforeUnmount() {}, onMounted(cb) { mount = cb },
    useRoute: () => ({ name: 'Register', query }), useRouter: () => ({ replace() {} }),
    useRegisterDraft: () => ({ registerForm, agreeTerms: ref(true), clearRegisterDraft() { registerForm.value.inviteCode = '' } }),
    getBusinessConfig: config, getLoginCaptcha: async () => ({ data: {} }),
    getInviterPreview: async code => { previews.push(code); return { data: { valid } } },
    register: async data => { submissions.push(data); return { data: {} } }, applyShopSession() {},
    window: { setTimeout(fn, ms) { if (ms === 850) fn() }, clearTimeout() {} }, document: { querySelector: () => null },
  }
  vm.runInNewContext(setup + '\nthis.page = { loginForm, invitationEnabled, inviteCodeLocked, invitationModeError, loadInvitationMode, submit, switchMode }', context)
  mount()
  await flush()
  context.page.loginForm.value.captchaCode = 'TEST'
  return { ...context.page, previews, submissions, registerForm }
}

test('一体 H5 关闭邀请时不显示邀请码、不校验旧链接或草稿，注册保留其他字段', async () => {
  assert.match(view, /v-if="invitationEnabled"[^>]*>\s*<label for="register-invite-code"/)
  for (const query of [{}, { inviteCode: 'OLDLINK1' }, { code: 'invalid' }]) {
    const page = await registration({ query, config: async () => ({ data: { invitationEnabled: '0' } }), draft: 'OLDLINK2' })
    assert.equal(page.invitationEnabled.value, false)
    assert.equal(page.registerForm.value.inviteCode, '')
    await page.submit()
    assert.deepEqual(page.previews, [])
    assert.equal(page.submissions[0].inviteCode, '')
    assert.equal(page.submissions[0].username, 'testUser')
  }
})

test('一体 H5 存量邀请仍为选填，有效链接锁定且校验，无效码不能提交', async () => {
  const config = async () => ({ data: { invitationEnabled: 1 } })
  const plain = await registration({ config })
  await plain.submit()
  assert.equal(plain.submissions[0].inviteCode, '')
  for (const valid of [true, false]) {
    const page = await registration({ query: { code: 'democode' }, config, valid })
    assert.equal(page.inviteCodeLocked.value, true)
    await page.submit()
    assert.deepEqual(page.previews, ['DEMOCODE'])
    assert.equal(page.submissions.length, valid ? 1 : 0)
    if (valid) assert.equal(page.submissions[0].inviteCode, 'DEMOCODE')
  }
})

test('一体 H5 注册规则读取失败或缺失时暂停注册，重试保留来源', async () => {
  const results = [() => { throw new Error('offline') }, () => ({ data: {} }), () => ({ data: { invitationEnabled: '1' } })]
  const page = await registration({ query: { inviteCode: 'LINK1234' }, config: () => results.shift()() })
  for (let i = 0; i < 2; i++) {
    assert.equal(page.invitationModeError.value, true)
    await page.submit()
    assert.equal(page.submissions.length, 0)
    assert.deepEqual(page.previews, [])
    await page.loadInvitationMode()
  }
  await page.submit()
  assert.equal(page.submissions[0].inviteCode, 'LINK1234')
})

test('返回登录后迟到的注册规则不能恢复旧邀请码或触发预览', async () => {
  let complete
  const page = await registration({ query: { code: 'LINK1234' }, config: () => new Promise(resolve => { complete = resolve }) })
  await page.submit()
  assert.equal(page.submissions.length, 0)
  page.switchMode('login')
  await nextTick()
  complete({ data: { invitationEnabled: 1 } })
  await flush()
  assert.deepEqual(page.previews, [])
  assert.equal(page.registerForm.value.inviteCode, '')
})
