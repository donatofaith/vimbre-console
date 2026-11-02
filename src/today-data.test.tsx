import {describe,it,expect}from 'vitest'
import {renderToStaticMarkup}from 'react-dom/server'
import {trendSegments,todayValue}from './today-data'
import {TodaySparkline}from './Today'
describe('Today trends and values',()=>{
 it('keeps gaps in their original dates',()=>{const s=trendSegments([{day:'1',value:2},{day:'2',value:null},{day:'3',value:4}]);expect(s).toHaveLength(2);expect(s[0][0]).toMatch(/^4,/);expect(s[1][0]).toMatch(/^236,/)});
 it('does not fabricate a chart from one recorded point',()=>{expect(trendSegments([{day:'1',value:null},{day:'2',value:2}])).toEqual([])});
 it('renders flat zero without invalid coordinates',()=>{const html=renderToStaticMarkup(<TodaySparkline label="Daily signups" series={[{day:'1',value:0},{day:'2',value:0}]}/>);expect(html).toContain('polyline');expect(html).not.toMatch(/NaN|Infinity/);expect(html).toContain('Daily signups')});
 it('treats non-finite points as missing',()=>{expect(trendSegments([{day:'1',value:NaN},{day:'2',value:2}])).toEqual([])});
 it('preserves GBP minor units and USD whole units',()=>{expect(todayValue('monthly_billing',2900)).toBe('£29.00');expect(todayValue('ai_cost_usd',12.5)).toBe('US$12.50')});
 it('distinguishes missing values and recorded zero',()=>{expect(todayValue('paying_companies',null)).toBe('Not available');expect(todayValue('paying_companies',0)).toBe('0')});
})
