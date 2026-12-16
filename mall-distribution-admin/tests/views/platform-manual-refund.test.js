import { describe, it, expect, vi } from 'vitest'
import fs from 'node:fs'
import vm from 'node:vm'
const source=fs.readFileSync(process.cwd()+'/src/views/shop/orders.vue','utf8')
function harness(){
 const context={isMerchantUser:{value:false},hasPendingAfterSale:r=>(r.afterSales||[]).some(s=>[0,4,5,6,7,8].includes(Number(s.status))),
 currentOrder:{value:null},manualRefundForm:{value:{}},manualRefundLoading:{value:false},manualRefundRemainingAmount:{value:100},manualRefundDialogVisible:{value:true},currentOperator:{value:{id:'19',name:'测试'}},
 ElMessage:{warning:vi.fn(),success:vi.fn()},manualRefundShopOrder:vi.fn().mockResolvedValue({data:{status:6}}),fetchOrders:vi.fn(),fetchWorkSummary:vi.fn(),money:String}
 vm.createContext(context)
 vm.runInContext(source.slice(source.indexOf('const refundedQuantity ='),source.indexOf('const selectedRefundQuantity ='))+';this.remaining=remainingRefundQuantity',context)
 vm.runInContext(source.slice(source.indexOf('const manualRefundUnavailableLabel ='),source.indexOf('const canRefundUnshippedWithoutReturn'))+';this.eligible=canManualRefund',context)
 vm.runInContext(source.slice(source.indexOf('const submitManualRefund ='),source.indexOf('const openAudit ='))+';this.submit=submitManualRefund',context)
 return context
}
const paid=(status=3)=>({order:{id:'2000000000000000001',status,payTime:'2026-01-01',payAmount:100,totalAmount:100,payType:'WECHAT'},items:[{id:'2000000000000000002',quantity:2}],afterSales:[],afterSaleSelfServiceEnabled:false,afterSaleDeadline:'2026-01-02'})
describe('platform manual refund behavior',()=>{
 it('permits paid expired or closed orders and refuses unpaid, unknown channel and processing',()=>{const h=harness();for(const status of [0,1,2,3,4])expect(h.eligible(paid(status))).toBe(true);let r=paid();r.order.payTime=null;expect(h.eligible(r)).toBe(false);r=paid();r.order.payType='UNKNOWN';expect(h.eligible(r)).toBe(false);r=paid();r.afterSales=[{status:6}];expect(h.eligible(r)).toBe(false);h.isMerchantUser.value=true;expect(h.eligible(paid())).toBe(false)})
 it('keeps long item IDs and reports processing without claiming completed',async()=>{const h=harness();h.currentOrder.value=paid(4);h.manualRefundForm.value={refundMode:'QUANTITY',items:{'2000000000000000002':1},reason:'核实原因'};await h.submit();expect(h.manualRefundShopOrder).toHaveBeenCalledTimes(1);expect(h.manualRefundShopOrder.mock.calls[0][1].items[0].orderItemId).toBe('2000000000000000002');expect(h.ElMessage.success).toHaveBeenCalledWith('退款申请已登记，等待渠道确认，请勿重复发起');expect(h.manualRefundLoading.value).toBe(false)})
 it('excludes already refunded lines with mixed ID types and keeps distinct long IDs', async () => {
   const h = harness()
   const row = paid()
   const second = row.items[0]
   const other = { id: '2000000000000000003', quantity: 1 }
   row.items.push({ id: 11, quantity: 1 }, other)
   row.afterSales = [{ status: 1, applyType: 4, refundAmount: 50, productRefundAmount: 50,
     items: [{ orderItemId: '11', refundQuantity: 1 }, { orderItemId: second.id, refundQuantity: 1 }] }]
   expect(row.items.map(item => h.remaining(row, item))).toEqual([1, 0, 1])
   h.currentOrder.value = row
   h.manualRefundForm.value = { refundMode: 'QUANTITY', items: { '11': 1 }, reason: '核实原因' }
   await h.submit()
   expect(h.manualRefundShopOrder).not.toHaveBeenCalled()
   h.manualRefundForm.value.items = { [other.id]: 1 }
   await h.submit()
   expect(h.manualRefundShopOrder.mock.calls[0][1].items).toEqual([{ orderItemId: other.id, quantity: 1 }])
 })
 it('blocks duplicate clicks and empty reason',async()=>{const h=harness();h.currentOrder.value=paid();h.manualRefundForm.value={items:{'2':1},reason:''};await h.submit();expect(h.manualRefundShopOrder).not.toHaveBeenCalled();h.manualRefundForm.value.reason='核实';h.manualRefundLoading.value=true;await h.submit();expect(h.manualRefundShopOrder).not.toHaveBeenCalled()})
})
