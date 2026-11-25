// Optional verification adapter for Linux serverless build images that lack Chromium libraries.
// Only loaded explicitly by NODE_OPTIONS in the verification build. Production code is unaffected.
const {chromium}=require('playwright')
const launch=chromium.launch.bind(chromium)
chromium.launch=async(options={})=>{
 const {default:runtime}=await import('@sparticuz/chromium')
 return launch({...options,executablePath:await runtime.executablePath(),args:[...runtime.args,...(options.args??[])]})
}
