// Structurally valid, unsigned test JWT for mocked auth endpoints only.
// This token cannot authenticate against a real Supabase project.
exports.fixtureToken=(user,aal='aal2')=>{
 const encode=value=>Buffer.from(JSON.stringify(value)).toString('base64url')
 const now=Math.floor(Date.now()/1000)
 return [encode({alg:'HS256',typ:'JWT'}),encode({sub:user.id,role:'authenticated',aud:'authenticated',aal,amr:[{method:'password',timestamp:now}],iat:now,exp:now+3600,session_id:'22222222-2222-4222-8222-222222222222'}),'fixture'].join('.')
}
