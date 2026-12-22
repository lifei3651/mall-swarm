import { describe, expect, it, vi } from 'vitest'
import { readFileSync } from 'node:fs'
import vm from 'node:vm'
import { computed, reactive, ref, h, nextTick } from 'vue'
import { mount } from '@vue/test-utils'
import { parse as parseSfc } from '@vue/compiler-sfc'
import { parse as parseTemplate } from '@vue/compiler-dom'

const source=readFileSync('src/views/system/admin-users.vue','utf8')
function harness(optionsResult={data:[]}, merchantId=null, basicView=true) {
 const sfc=parseSfc(source).descriptor
 const script=sfc.scriptSetup.content.replace(/^import\s[\s\S]*?from\s+['"][^'"]+['"]\s*$/gm,'')
 const api={updateAdminUser:vi.fn(async()=>({data:{}})),saveAdminUser:vi.fn(async()=>({data:{}})),listAdminUsers:vi.fn(async()=>({data:{list:[],total:0}})),listPermissionOptions:vi.fn(async()=>({data:[]})),listAdminMerchantOptions:vi.fn(()=>optionsResult instanceof Error ? Promise.reject(optionsResult):Promise.resolve(optionsResult)),issueAdminTemporaryCredential:vi.fn(async()=>({data:{}})),updateAdminStatus:vi.fn(),unlockAdminUser:vi.fn()}
 const c={computed,reactive,ref,...api,onMounted:f=>c.mounted=f,useAppStore:()=>({userInfo:{id:1,merchantId},hasPermission:()=>basicView}),useSearchAutoRestore:()=>({markSearchApplied:()=>{}}),validateSearchKeyword:()=>({valid:true,keyword:''}),formatDateTimeCell:()=>'',ElMessage:{success:()=>{},warning:()=>{}},ElMessageBox:{confirm:async()=>{}}}
 vm.runInNewContext(script+'\nthis.subject={canEditAccounts,protectedMerchantAccount,openEditor,submitUser,form,formRef,merchantOptions,merchantOptionsLoading,merchantOptionsError,fetchMerchantOptions,openPassword,submitPassword,passwordForm}',c)
 c.subject.formRef.value={validate:async()=>{}};return c
}
describe('admin account compatibility with synthetic data',()=>{
 it('edit omits immutable legacy username and preserves null platform ownership',async()=>{
  const c=harness();c.subject.openEditor({id:42,username:'1234',nickname:'Synthetic operator',permissions:'admin:read'});c.subject.form.currentAdminPassword='SyntheticConfirm_2026!';await c.subject.submitUser()
  expect(c.updateAdminUser).toHaveBeenCalledWith(42,expect.objectContaining({merchantId:null}));expect(c.updateAdminUser.mock.calls[0][1]).not.toHaveProperty('username');expect(c.saveAdminUser).not.toHaveBeenCalled()
 })
 it('empty merchant list has an explicit selectable null platform option',async()=>{
  const c=harness();await c.mounted();expect(c.subject.merchantOptions.value).toEqual([]);expect(c.subject.merchantOptionsError.value).toBe('')
  const ast=parseTemplate(parseSfc(source).descriptor.template.content);const nodes=[]
  function walk(n){if(n.tag)nodes.push(n);for(const x of n.children||[])walk(x)}walk(ast)
  const select=nodes.find(n=>n.tag==='el-select'&&n.props.some(p=>p.type===7&&p.name==='model'&&p.exp.content==='form.merchantId'))
  const options=select.children.filter(n=>n.tag==='el-option');expect(options).toHaveLength(2)
  expect(options.some(n=>n.props.some(p=>p.name==='label'&&p.value?.content==='平台后台账号')&&n.props.some(p=>p.type===7&&p.arg?.content==='value'&&p.exp.content==='null'))).toBe(true)
  expect(source).toContain(`:empty-values="[undefined, '']"`)
  const {ElSelect,ElOption}=await vi.importActual('element-plus');const wrapper=mount({render:()=>h(ElSelect,{modelValue:null,emptyValues:[undefined,''],placeholder:'请选择账号归属'},()=>h(ElOption,{label:'平台后台账号',value:null}))});await nextTick();await nextTick();expect(wrapper.text()).toContain('平台后台账号');wrapper.unmount()
 })
 it('option failure remains distinct from empty and does not stop user loading or overwrite binding',async()=>{
  const c=harness(new Error('Synthetic option read failure'));c.subject.openEditor({id:42,username:'1234',merchantId:10,permissions:'admin:read'});await c.mounted();expect(c.listAdminUsers).toHaveBeenCalled();expect(c.subject.merchantOptionsError.value).toContain('加载失败');expect(c.subject.form.merchantId).toBe(10)
  await c.subject.submitUser();expect(c.updateAdminUser).not.toHaveBeenCalled()
 })
 it('new account includes its username and merchant portal skips platform options request',async()=>{
  const c=harness();c.subject.openEditor();c.subject.form.username='new_admin';c.subject.form.currentAdminPassword='SyntheticConfirm_2026!';await c.subject.submitUser();expect(c.saveAdminUser).toHaveBeenCalledWith(expect.objectContaining({username:'new_admin',merchantId:null}));const merchant=harness({data:[]},10);await merchant.mounted();expect(merchant.listAdminMerchantOptions).not.toHaveBeenCalled()
 })
 it.each([null,10])('saves order-only grants without adding business read for merchant %s',async merchantId=>{
  const c=harness({data:[]},merchantId)
  c.subject.openEditor()
  c.subject.form.username='shipping_staff'
  c.subject.form.permissions=['shop:order']
  await c.subject.submitUser()
  expect(c.saveAdminUser.mock.calls[0][0].permissions).toEqual(['shop:order'])
 })
 it('temporary credential action sends confirmation only, no username',async()=>{
  const c=harness();c.subject.openPassword({id:42,username:'1234'});c.subject.passwordForm.currentAdminPassword='SyntheticConfirm_2026!';await c.subject.submitPassword()
  expect(c.issueAdminTemporaryCredential).toHaveBeenCalledWith(42,{currentAdminPassword:'SyntheticConfirm_2026!'});expect(c.updateAdminUser).not.toHaveBeenCalled()
 })
})

it('商户只给本店下属开放确认操作，平台沿用原管理路径', () => {
  const { protectedMerchantAccount } = harness(undefined, 88).subject
  const row = { id: 2, merchantId: 88, roleCode: 'MERCHANT_STAFF', permissions: 'shop:order' }
  expect(protectedMerchantAccount(row)).toBe(false)
  for (const changed of [{ id: 1 }, { merchantId: 89 }, { roleCode: 'MERCHANT_OWNER' }, { permissions: 'merchant:staff-manage' }]) {
    expect(protectedMerchantAccount({ ...row, ...changed })).toBe(true)
  }
  expect(harness().subject.protectedMerchantAccount({ ...row, roleCode: 'MERCHANT_OWNER' })).toBe(false)
})

it('仅授子账号管理的负责人可操作本店员工状态，不能新增、编辑或重发凭据', () => {
  const limited = harness(undefined, 88, false).subject
  expect(limited.canEditAccounts.value).toBe(false)
  expect(limited.protectedMerchantAccount({ id: 2, merchantId: 88, roleCode: 'MERCHANT_STAFF' })).toBe(false)
  expect(harness(undefined, 88).subject.canEditAccounts.value).toBe(true)
})
