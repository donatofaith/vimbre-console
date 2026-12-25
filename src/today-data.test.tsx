import {describe,it,expect}from 'vitest'
import {renderToStaticMarkup}from 'react-dom/server'
import {todayValue,type TrendPoint}from './today-data'
import {BillingTrend}from './Today'
const draw=(values:(number|null)[])=>renderToStaticMarkup(<BillingTrend series={values.map((value,i):TrendPoint=>({day:`2026-12-0${i+1}`,value}))}/>)
describe('Today trends and values',()=>{
 it('leaves a gap where a date has no recorded figure',()=>{const html=draw([200,300,null,400,500]);expect(html.match(/class="line"/g)).toHaveLength(2)})
 it('does not fabricate a chart from one recorded point',()=>{expect(draw([null,200])).not.toContain('<svg')})
 it('renders flat zero without invalid coordinates',()=>{const html=draw([0,0]);expect(html).toContain('class="line"');expect(html).not.toMatch(/NaN|Infinity/)})
 it('treats non-finite points as missing',()=>{expect(draw([NaN,200])).not.toContain('<svg')})
 it('preserves GBP minor units and USD whole units',()=>{expect(todayValue('monthly_billing',2900)).toBe('£29.00');expect(todayValue('ai_cost_usd',12.5)).toBe('US$12.50')})
 it('distinguishes missing values and recorded zero',()=>{expect(todayValue('paying_companies',null)).toBe('Not available');expect(todayValue('paying_companies',0)).toBe('0')})
})
