export type BlogCapabilities={rich_text_version:number;tables:boolean;image_only_sections:boolean}
/** Publishing is unlocked only after the live Vimbre site confirms its renderer version. */
export async function verifyRichPublishing(fetcher:typeof fetch=fetch):Promise<void>{
 let response:Response
 try { response=await fetcher('https://vimbre.com/api/blog?format=capabilities',{method:'GET',cache:'no-store',mode:'cors',signal:AbortSignal.timeout(7000)}) }
 catch { throw Error('The live website could not be checked. Keep this draft saved and retry publishing later.') }
 if(!response.ok)throw Error('The live website has not enabled rich-text publishing. Keep this draft saved.')
 let info:unknown
 try {info=await response.json()}catch{throw Error('The live website could not confirm rich-text support.')} 
 if(!info||typeof info!=='object'||Array.isArray(info))throw Error('The live website could not confirm rich-text support.')
 const c=info as Partial<BlogCapabilities>
 if(c.rich_text_version!==1||c.tables!==true||c.image_only_sections!==true)
   throw Error('The live website has not enabled rich-text publishing. Keep this draft saved.')
}
