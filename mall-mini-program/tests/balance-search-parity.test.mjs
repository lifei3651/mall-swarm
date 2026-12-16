import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { commerceEnv } from './helpers/commerce-env.mjs'
const deferred = () => { let resolve; const promise = new Promise(ok => { resolve = ok }); return { promise, resolve } }
const clone = value => JSON.parse(JSON.stringify(value))
test('售后估算复用H5优惠分摊、已退金额扣除、整单未发货退运费和换货零退款', () => {
  const policy=commerceEnv().load('pages/order-detail/policy')
  const detail={order:{status:1,totalAmount:100,discountAmount:20,freightAmount:8},items:[{id:'1',quantity:2,totalAmount:100}],afterSales:[]}
  assert.deepEqual(clone(policy.refundEstimate(detail,[{id:'1',selectedQuantity:1}],1)),{product:40,freight:0,total:40})
  assert.equal(policy.refundEstimate(detail,[{id:'1',selectedQuantity:2}],2).total,88)
  detail.afterSales=[{applyType:1,status:1,productRefundAmount:40,items:[{orderItemId:'1',refundQuantity:1}]}]
  assert.equal(policy.refundEstimate(detail,[{id:'1',selectedQuantity:1}],1).total,48)
  detail.order.status=2;assert.equal(policy.refundEstimate(detail,[{id:'1',selectedQuantity:1}],1).total,40)
  assert.equal(policy.refundEstimate(detail,[{id:'1',selectedQuantity:1}],3).total,0)
})
test('仍为待发货但已有包裹或旧运单，退完剩余商品也不预估退运费', () => {
  const policy = commerceEnv().load('pages/order-detail/policy')
  const item = { id: '1', quantity: 1, totalAmount: 10 }
  const detail = { order: { status: 1, totalAmount: 10, freightAmount: 8 }, items: [item] }
  const selected = [{ id: '1', selectedQuantity: 1 }]
  for (const record of [
    { ...detail, shipments: [{ shipmentQuantity: 1 }] },
    { ...detail, order: { ...detail.order, deliveryNo: 'SYNTHETIC' } },
  ]) {
    assert.deepEqual(clone(policy.refundEstimate(record, selected, 4)), { product: 10, freight: 0, total: 10 })
  }
})

test('未用券的多行退款按后台逐行取整，退完时以剩余商品款为准', () => {
  const policy = commerceEnv().load('pages/order-detail/policy')
  const items = ['1','2','3','4'].map(id => ({ id, quantity: 1, totalAmount: '1.01', selectedQuantity: 1 }))
  const detail = { order: { status: 2, totalAmount: '4.04', discountAmount: '2.02' }, items }
  assert.equal(policy.refundEstimate(detail, items.slice(0, 2), 2).total, 1.02)
  assert.equal(policy.refundEstimate(detail, items, 2).total, 2.02)
  detail.afterSales = [{ applyType: 2, status: 1, productRefundAmount: '1.02',
    items: items.slice(0, 2).map(item => ({ orderItemId: item.id, refundQuantity: 1 })) }]
  assert.equal(policy.refundEstimate(detail, items.slice(2), 2).total, 1)
})

const wallet = { balance: '100.00', hasPaymentPassword: true, paymentPasswordLocked: false }
test('订单取消、收货、撤销售后、换货收货的旧确认框不能作用到新登录会话', async () => {
  for (const handler of ['receive','cancelOrder','cancelAfterSale','receiveExchange']) {
    const env=commerceEnv(),page=env.page('order-detail');let dialog;env.wx.showModal=options=>{dialog=options}
    page.setData({rows:[{order:{id:'10'},afterSales:[{id:'10',canReceiveExchange:true}]}]});page[handler]({currentTarget:{dataset:{id:'10'}}});assert.ok(dialog)
    env.token('another');await dialog.success({confirm:true});assert.equal(env.calls.length,0)
  }
})
test('售后上传旧账号的401不清除新会话，也不接纳旧文件结果', async () => {
  const env=commerceEnv(),page=env.page('after-sale');let upload;env.wx.uploadFile=options=>{upload=options};page.setData({orderId:'10'})
  const task=page.uploadProof({path:'/tmp/local-only.png'});env.token('another');upload.success({statusCode:401,data:'{"code":401}'})
  await assert.rejects(task,/登录状态/);assert.equal(env.storage.get('mall_mini_access_token'),'another')
})
test('评价正在提交时切后台不解除互斥锁，回来连点仍只有一次请求', async () => {
  const pending=deferred(),env=commerceEnv(()=>pending.promise),page=env.page('order-review');page.productId='10';page.reviewOrderItemId='100';page.setData({reviewContent:'测试评价',reviewRating:5})
  const task=page.submitReview();page.onHide();page.purchaseInactive=false;await page.submitReview();assert.equal(env.calls.length,1);pending.resolve({});await task;assert.equal(page.data.reviewSubmitting,false)
})
const rows = [{ order: { id: '11', tradeId: '70', payType: 'BALANCE', status: 0, payAmount: '20.00' } }, { order: { id: '12', tradeId: '70', payType: 'BALANCE', status: 0, payAmount: '30.00' } }]
function setup(respond) {
  let currentRows = clone(rows)
  const env = commerceEnv(async options => options.url === '/shop/wallet/summary' ? wallet : respond?.(options))
  const balance = env.load('utils/balance-order'), policy = env.load('pages/order-detail/policy')
  const page = env.page('order-detail')
  page.load = async () => { page.setData({ rows: clone(currentRows), ...policy.paymentSummary(currentRows) }); return true }
  page.setData({ ...balance.data, rows: clone(rows), ...policy.paymentSummary(rows) })
  return { env, page, policy, setRows(value) { currentRows = clone(value) } }
}
test('余额续付必须同一父交易、同一渠道、完整正数金额；不把子单金额当总额', () => {
  const {policy}=setup(); assert.equal(policy.paymentSummary(rows).totalText,'50.00'); assert.equal(policy.paymentSummary(rows).payOrderId,'11')
  for (const changed of [rows.map(r=>({...r,order:{...r.order,payAmount:0}})),[rows[0],{order:{...rows[1].order,payType:'WECHAT'}}],[rows[0],{order:{...rows[1].order,tradeId:'71'}}],[rows[0],{order:{...rows[1].order,payAmount:-1}}]]) assert.equal(policy.paymentSummary(changed).payOrderId,'')
})
test('余额付款提交H5同接口和独立密码，重复点击只有一次；成功以重查状态为准', async () => {
  const pending=deferred(); const s=setup(()=>pending.promise),{env,page}=s
  await page.openBalancePayment(); assert.equal(page.data.balanceDialog,true)
  page.balanceInput({detail:{value:'654321'}}); const payment=page.confirmBalancePayment(); await new Promise(resolve=>setImmediate(resolve))
  await page.confirmBalancePayment(); assert.equal(env.calls.filter(c=>c.method==='POST').length,1)
  const post=env.calls.find(c=>c.method==='POST'); assert.equal(post.url,'/shop/wallet/orders/11/pay'); assert.deepEqual(post.data,{paymentPassword:'654321'}); assert.ok(post.idempotencyKey)
  s.setRows(rows.map(r=>({...r,order:{...r.order,status:1}}))); pending.resolve({}); await payment
  assert.ok(env.notices.some(n=>n.includes('支付已确认'))); assert.equal(page.data.balancePassword,''); assert.equal(page.data.balanceBusy,false)
})
test('余额不足、锁定、状态失败不弹付款；金额变更或切换账号不能提交', async () => {
  for (const bad of [null,{...wallet,balance:1},{...wallet,paymentPasswordLocked:true}]) {
    const env=commerceEnv(()=>bad),page=env.page('order-detail'); page.load=async()=>true; page.setData({rows:clone(rows),payOrderId:'11',paymentChannel:'BALANCE',totalText:'50.00'}); await page.openBalancePayment(); assert.equal(page.data.balanceDialog,false); assert.equal(page.data.actingId,null)
  }
  const s=setup(),{page,env}=s; await page.openBalancePayment(); page.balanceInput({detail:{value:'654321'}}); s.setRows(rows.map(r=>({...r,order:{...r.order,payAmount:10}}))); await page.confirmBalancePayment(); assert.equal(env.calls.some(c=>c.method==='POST'),false)
  await page.openBalancePayment(); page.balanceInput({detail:{value:'654321'}}); env.token('another'); await page.confirmBalancePayment(); assert.equal(env.calls.some(c=>c.method==='POST'),false)
})
test('余额请求结果未知不冒充成功、不重建订单；相同订单重试保持幂等键', async () => {
  const s=setup(()=>{throw new Error('请求超时')}),{page,env}=s
  for(let i=0;i<2;i++){await page.openBalancePayment();page.balanceInput({detail:{value:'654321'}});await page.confirmBalancePayment()}
  const posts=env.calls.filter(c=>c.method==='POST'); assert.equal(posts.length,2); assert.equal(posts[0].idempotencyKey,posts[1].idempotencyKey); assert.ok(env.notices.some(n=>n.includes('如已扣款，勿重复付款'))); assert.equal(env.calls.some(c=>c.url==='/shop/orders'&&c.method==='POST'),false)
})
test('旧待支付余额单在原付款页设置密码，不跳账号设置、不直接扣款', async () => {
  const env=commerceEnv(({url})=>url==='/shop/wallet/summary'?{...wallet,hasPaymentPassword:false}:{}),page=env.page('order-detail')
  page.load=async()=>true;page.setData({rows:clone(rows),payOrderId:'11',paymentChannel:'BALANCE',totalText:'50.00'})
  await page.openBalancePayment()
  assert.equal(page.data.balanceDialog,true)
  assert.equal(page.data.balanceWallet.hasPaymentPassword,false)
  assert.equal(env.routes.length,0)
  await page.confirmBalancePayment()
  assert.equal(env.calls.some(c=>c.url==='/shop/wallet/orders/11/pay'),false)
  const template=readFileSync(new URL('../templates/balance-payment.wxml',import.meta.url),'utf8')
  assert.match(template,/bindtap="saveBalanceSetup"/)
  page.closeBalance()
  assert.equal(page.data.balanceDialog,false)
  assert.equal(page.data.balanceSetupForm.loginPassword,'')
})
test('旧待支付余额单短信与首次密码成功后才能续付，不重建订单', async () => {
  let configured=false
  const env=commerceEnv(({url})=>{
    if(url==='/shop/wallet/summary') return {...wallet,hasPaymentPassword:configured}
    if(url==='/shop/wallet/payment-password'){configured=true;return {}}
    return {}
  }),page=env.page('order-detail')
  page.load=async()=>true;page.setData({rows:clone(rows),payOrderId:'11',paymentChannel:'BALANCE',totalText:'50.00'})
  await page.openBalancePayment()
  await page.sendBalanceSetupCode()
  for(const [field,value] of Object.entries({loginPassword:'login-secret',smsCode:'123456',newPassword:'654321',confirmPassword:'654321'}))
    page.balanceSetupInput({currentTarget:{dataset:{field}},detail:{value}})
  await page.saveBalanceSetup()
  assert.equal(page.data.balanceWallet.hasPaymentPassword,true)
  assert.equal(page.data.balanceSetupForm.loginPassword,'')
  assert.equal(env.calls.some(c=>c.url==='/shop/wallet/orders/11/pay'),false)
  page.balanceInput({detail:{value:'654321'}})
  await page.confirmBalancePayment()
  assert.equal(env.calls.filter(c=>c.url==='/shop/wallet/orders/11/pay').length,1)
  assert.equal(env.calls.some(c=>c.url==='/shop/orders'),false)
  assert.equal(env.routes.length,0)
  page.onHide()
})
test('旧待支付单设置失败或离页晚响应不显示已设成功', async () => {
  let resolveSetup
  const env=commerceEnv(({url})=>url==='/shop/wallet/summary'?{...wallet,hasPaymentPassword:false}
    :url==='/shop/wallet/payment-password'?new Promise(resolve=>{resolveSetup=resolve}):{}),page=env.page('order-detail')
  page.load=async()=>true;page.setData({rows:clone(rows),payOrderId:'11',paymentChannel:'BALANCE',totalText:'50.00'})
  await page.openBalancePayment()
  await page.saveBalanceSetup()
  assert.match(page.data.balanceSetupError,/登录密码/)
  for(const [field,value] of Object.entries({loginPassword:'login-secret',smsCode:'123456',newPassword:'654321',confirmPassword:'654321'}))
    page.balanceSetupInput({currentTarget:{dataset:{field}},detail:{value}})
  const pending=page.saveBalanceSetup()
  page.onHide()
  resolveSetup({});await pending
  assert.equal(page.data.balanceDialog,false)
  assert.equal(page.data.balanceSetupForm.newPassword,'')
  assert.equal(page.data.balanceWallet.hasPaymentPassword,false)
  assert.equal(env.calls.some(c=>c.url==='/shop/wallet/orders/11/pay'),false)
})
test('旧待支付单设置接口拒绝时仍停留原订单，不产生扣款请求', async () => {
  const env=commerceEnv(({url})=>{
    if(url==='/shop/wallet/summary')return {...wallet,hasPaymentPassword:false}
    if(url==='/shop/wallet/payment-password')throw new Error('验证码错误')
    return {}
  }),page=env.page('order-detail')
  page.load=async()=>true;page.setData({rows:clone(rows),payOrderId:'11',paymentChannel:'BALANCE',totalText:'50.00'})
  await page.openBalancePayment()
  for(const [field,value] of Object.entries({loginPassword:'login-secret',smsCode:'123456',newPassword:'654321',confirmPassword:'654321'}))
    page.balanceSetupInput({currentTarget:{dataset:{field}},detail:{value}})
  await page.saveBalanceSetup()
  assert.match(page.data.balanceSetupError,/验证码错误/)
  assert.equal(page.data.balanceWallet.hasPaymentPassword,false)
  assert.equal(page.data.balanceSetupForm.loginPassword,'')
  assert.equal(env.calls.some(c=>c.url==='/shop/wallet/orders/11/pay'),false)
  page.onHide()
})
test('首页分类筛选仍留原页、60条查询、最近5条去重，不读取剪贴板', async () => {
  const env=commerceEnv(()=>({list:[]})),page=env.page('home'); await page.filterProducts(); assert.equal(env.routes.length,0); assert.deepEqual(env.calls.at(-1).params,{status:1,pageNum:1,pageSize:60,keyword:'',categoryName:''})
  await page.openCategory({currentTarget:{dataset:{name:'健康'}}}); assert.equal(env.calls.at(-1).params.categoryName,'健康'); await page.openCategory({currentTarget:{dataset:{name:'健康'}}}); assert.equal(env.calls.at(-1).params.categoryName,'')
  const history=env.load('utils/search-history'); for(const word of ['1','2','3','4','5','6','3'])history.remember(word); assert.deepEqual(Array.from(history.list()),['3','6','5','4','2']); await page.clearFilter(); assert.equal(page.data.searchedKeyword,'')
})
test('首页分类最多展示8个，4列自动换行并将不足一行的分类居中', async () => {
  const env=commerceEnv(({url})=>url==='/shop/home'?{categoryList:Array.from({length:10},(_,i)=>({id:String(i+1),categoryName:`分类${i+1}`})),displayConfig:{},featuredProducts:[]}:[]),page=env.page('home')
  await page.fetchHome(); assert.equal(page.data.home.categoryList.length,8); assert.equal(page.data.home.categoryCount,8)
  const view=readFileSync(new URL('../pages/home/index.wxml',import.meta.url),'utf8'),css=readFileSync(new URL('../pages/home/index.wxss',import.meta.url),'utf8')
  assert.match(view,/category-count-\{\{home.categoryCount\}\}/); assert.match(css,/flex-wrap:\s*wrap/); assert.match(css,/justify-content:\s*center/)
})
test('首页慢分类筛选/慢刷新不能覆盖新筛选；离开后不回写商品', async () => {
  const oldHome=deferred(),newProducts=deferred()
  const env=commerceEnv(({url})=>url==='/shop/home'?oldHome.promise:newProducts.promise),page=env.page('home')
  const refresh=page.fetchHome(true);const search=page.openCategory({currentTarget:{dataset:{name:'新分类'}}});newProducts.resolve({list:[{id:'2',name:'新结果'}]}); await search;oldHome.resolve({categoryList:[],displayConfig:{},featuredProducts:[{id:'1',name:'旧结果'}]});await refresh;assert.equal(page.data.products[0].id,'2')
  const delayed=deferred(),env2=commerceEnv(()=>delayed.promise),page2=env2.page('home');const work=page2.filterProducts();page2.onHide();delayed.resolve({list:[{id:'3'}]});await work;assert.equal(page2.data.products.length,0)
})
