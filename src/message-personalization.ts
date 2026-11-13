export type RecipientPreview={id:string;full_name:string;company:string;email:string;email_consent:'subscribed'|'unsubscribed'|'not_subscribed';analytics_cookies:'accepted'|'declined'|'unknown';advertising_cookies:'accepted'|'declined'|'unknown'}
export function personalise(template:string,person?:RecipientPreview,company?:string){
 const first=person?.full_name.trim().split(/\s+/)[0]||'Recipient'
 return template.replaceAll('{first_name}',first).replaceAll('{company_name}',company||person?.company||'Company')
}
export function recipientIds(value:string){return value.split(',').filter(id=>/^[a-f0-9-]{36}$/i.test(id)).slice(0,100)}
