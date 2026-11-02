import {describe,it,expect}from 'vitest'
import {taskName,planName,settingsChanges,settingValue,type AIModel}from './ai-settings-data'
const models:AIModel[]=[{id:'primary',provider:'anthropic',model_name:'Configured model',enabled:true,input_price_per_million:0.1,output_price_per_million:0.5}]
describe('AI configuration review',()=>{
 it('shows only actual changed fields and excludes version metadata',()=>{expect(settingsChanges({task:'tidy_text',revision:'old',enabled:true,max_output_tokens:100},{task:'tidy_text',revision:'new',enabled:true,max_output_tokens:200})).toEqual([{key:'max_output_tokens',old:100,new:200}])});
 it('keeps a removed backup distinct from a model default',()=>{expect(settingValue('fallback_model_id',null,models)).toBe('None');expect(settingValue('temperature',null,models)).toBe('Model default')});
 it('uses configured model names without inventing provider readiness',()=>{expect(settingValue('primary_model_id','primary',models)).toBe('Configured model');expect(settingValue('primary_model_id','missing',models)).toBe('Model no longer listed')});
 it('formats USD whole amounts with precision for small budgets',()=>{expect(settingValue('daily_cost_limit',0.25,models)).toBe('US$0.25');expect(settingValue('monthly_cost_limit',0,models)).toBe('US$0.00')});
 it('labels null enterprise limits and plan names clearly',()=>{expect(settingValue('daily_request_limit',null,models)).toBe('Company specific');expect(planName('starter')).toBe('Starter');expect(taskName('day_plan')).toBe('Plan my day')});
 it('recognizes pausing as a configuration change',()=>{expect(settingsChanges({enabled:true},{enabled:false})).toEqual([{key:'enabled',old:true,new:false}]);expect(settingValue('enabled',false,models)).toBe('Off')});
})
