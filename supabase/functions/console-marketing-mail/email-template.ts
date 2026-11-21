export type MessageMail = {title:string;body:string;link:string}

const ROOT = 'https://vimbre.com'
const LOGO = `${ROOT}/favicon-192.png`
const escapeHtml = (value:string) => value.replace(/[&<>"']/g, ch => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch] ?? ch))

function destination(path:string){
  return /^\/app\/(?!\/)[a-zA-Z0-9/_?=&%#.-]*$/.test(path) && !path.includes('..') ? ROOT + path : ROOT + '/app/updates'
}

export function renderMessageEmail(mail:MessageMail,unsubscribeUrl:string){
  const viewUrl=destination(mail.link)
  const paragraphs=mail.body.trim().split(/\n\s*\n/).filter(Boolean)
  const content=paragraphs.map(part=>`<p style="margin:0 0 20px;color:#44566f;font-size:16px;line-height:1.65">${escapeHtml(part).replace(/\n/g,'<br>')}</p>`).join('')
  const subject=escapeHtml(mail.title)
  const htmlContent=`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${subject}</title></head><body style="margin:0;padding:0;background:#f3f6fb;font-family:Arial,Helvetica,sans-serif;color:#0b1424"><div style="display:none;max-height:0;overflow:hidden;opacity:0">A message from Vimbre</div><table role="presentation" cellpadding="0" cellspacing="0" width="100%" style="background:#f3f6fb"><tr><td align="center" style="padding:32px 16px"><table role="presentation" cellpadding="0" cellspacing="0" width="100%" style="max-width:600px"><tr><td style="padding:0 4px 22px"><img src="${LOGO}" width="40" height="40" alt="Vimbre" style="display:inline-block;width:40px;height:40px;vertical-align:middle;border:0;border-radius:9px"><span style="display:inline-block;vertical-align:middle;margin-left:12px;color:#0b1424;font-size:24px;font-weight:700;letter-spacing:-.4px">Vimbre</span></td></tr><tr><td style="background:#ffffff;border:1px solid #e0e7f0;border-radius:16px;padding:36px 34px"><p style="margin:0 0 12px;color:#2563eb;font-size:12px;font-weight:700;letter-spacing:1.2px;text-transform:uppercase">Message from Vimbre</p><h1 style="margin:0 0 28px;color:#0b1424;font-size:26px;line-height:1.3;font-weight:700">${subject}</h1>${content}<table role="presentation" cellpadding="0" cellspacing="0" style="margin:30px 0 0"><tr><td bgcolor="#2563eb" style="border-radius:9px"><a href="${escapeHtml(viewUrl)}" style="display:inline-block;padding:14px 22px;color:#ffffff;font-size:15px;font-weight:700;text-decoration:none">View in Vimbre</a></td></tr></table></td></tr><tr><td style="padding:24px 6px;text-align:center;color:#64748b;font-size:12px;line-height:1.6">Vimbre · Work continuity software<br><a href="${escapeHtml(unsubscribeUrl)}" style="color:#44566f;text-decoration:underline">Unsubscribe from optional emails</a></td></tr></table></td></tr></table></body></html>`
  const textContent=`${mail.body.trim()}\n\nView in Vimbre: ${viewUrl}\n\nUnsubscribe from optional emails: ${unsubscribeUrl}`
  return {htmlContent,textContent}
}
