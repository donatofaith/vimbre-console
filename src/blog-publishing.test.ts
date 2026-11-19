import {describe,expect,it,vi} from 'vitest'
import {verifyRichPublishing} from './blog-publishing'
describe('rich publishing compatibility',()=>{
 it('unlocks only for the matching production renderer',async()=>{
  const fetcher=vi.fn().mockResolvedValue({ok:true,json:async()=>({rich_text_version:1,tables:true,image_only_sections:true})})
  await expect(verifyRichPublishing(fetcher as unknown as typeof fetch)).resolves.toBeUndefined()
  expect(fetcher).toHaveBeenCalledWith('https://vimbre.com/api/blog?format=capabilities',expect.objectContaining({cache:'no-store',mode:'cors'}))
 })
 it('blocks legacy renderers even when a request succeeds',async()=>{
  const fetcher=vi.fn().mockResolvedValue({ok:true,json:async()=>({rich_text_version:0,tables:false,image_only_sections:false})})
  await expect(verifyRichPublishing(fetcher as unknown as typeof fetch)).rejects.toThrow(/not enabled/)
 })
 it('fails closed when the live website is unavailable',async()=>{
  const fetcher=vi.fn().mockRejectedValue(Error('Network unreachable'))
  await expect(verifyRichPublishing(fetcher as unknown as typeof fetch)).rejects.toThrow(/could not be checked/)
 })
})
