import {describe,it,expect}from 'vitest'
import {renderToStaticMarkup}from 'react-dom/server'
import {SystemStatusView,systemTotals,type SystemData}from './SystemStatus'
const data:SystemData={checked_at:'2026-11-02T08:00:00Z',window_start:'2026-11-01T08:00:00Z',channels:[{kind:'task_reminders',total:4,failed:1,uncertain:1,pending:1,in_progress:0,accepted:1,last_recorded_at:null},{kind:'device_push',total:2,failed:2,uncertain:0,pending:0,in_progress:0,accepted:0,last_recorded_at:null},{kind:'capture_jobs',total:3,failed:3,uncertain:0,pending:0,in_progress:0,accepted:0,last_recorded_at:null}],ai:{total:3,failed:1,pending:1,last_recorded_at:null},scheduled:{total:12,needs_attention:1,failed_runs:2}}
describe('System status',()=>{
 it('counts email failures separately from push and Capture jobs',()=>{expect(systemTotals(data)).toEqual({reminders:1,emails:1,uncertain:1})});
 it('does not invent zero failures from pending work',()=>{expect(systemTotals({...data,channels:[]})).toEqual({reminders:0,emails:0,uncertain:0})});
 it('shows uncertainty and the provider delivery limitation',()=>{const html=renderToStaticMarkup(<SystemStatusView data={data}/>);expect(html).toContain('Unconfirmed outcomes:');expect(html).toContain('not confirmed delivery');expect(html).toContain('data-label="Unconfirmed"')});
 it('omits detailed schedules when the server does not return them',()=>{expect(renderToStaticMarkup(<SystemStatusView data={data}/>)).not.toContain('Scheduled job checks')});
 it('shows recorded recovery and retained failures for Engineering',()=>{const html=renderToStaticMarkup(<SystemStatusView data={{...data,jobs:[{name:'Task reminders',enabled:true,last_started_at:null,last_finished_at:null,state:'succeeded',failed_runs:2,grace_minutes:5}]}}/>);expect(html).toContain('Scheduled job checks');expect(html).toContain('Completed');expect(html).toContain('Not recorded');expect(html).toContain('Failed runs in 24 hours')});
})
