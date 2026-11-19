import{describe,expect,it}from 'vitest'
import{buildCostRegister,costRegisterCsv,summarizeCostRegister}from './finance-register'
const expenses=[{id:'1',description:'Hosting',vendor:'Provider',amount_minor:2900,currency:'GBP' as const,incurred_on:'2026-11-19',due_on:null,status:'paid' as const,paid_on:'2026-11-19',payment_reference:'ABC',gbp_minor:2900},{id:'2',description:'=SUM(1,2)',vendor:null,amount_minor:5000,currency:'USD' as const,incurred_on:'2026-11-17',due_on:null,status:'unpaid' as const,paid_on:null,payment_reference:null,gbp_minor:null}]
const payroll=[{id:'3',staff_name:'Staff',amount_minor:300000,currency:'NGN' as const,pay_month:'2026-11-01',due_on:'2026-11-30',status:'due' as const,paid_on:null,payment_reference:null}]
describe('Operating cost register',()=>{
 it('preserves original statuses, currency and missing conversions',()=>{const data=buildCostRegister(expenses,payroll,{usd_to_gbp:null,ngn_to_gbp:null});expect(data.map(x=>x.status)).toEqual(['Due','Paid','Unpaid']);expect(data[0].gbp_minor).toBeNull();expect(summarizeCostRegister(data)).toEqual({count:3,paidCount:1,pendingCount:2,missingFx:2,paidGbpMinor:2900,pendingGbpMinor:0})})
 it('converts payroll with a valid rate',()=>expect(buildCostRegister([],payroll,{usd_to_gbp:null,ngn_to_gbp:0.0005})[0].gbp_minor).toBe(150))
 it('escapes formula-like CSV cells',()=>{const csv=costRegisterCsv(buildCostRegister(expenses,payroll,{usd_to_gbp:null,ngn_to_gbp:null}));expect(csv).toContain("'=SUM(1,2)");expect(csv).toContain('"USD"');expect(csv).not.toContain('undefined')})
})
