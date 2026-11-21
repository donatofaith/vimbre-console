export type SupportReplyMail = { name: string; ticketNumber: string | number; ticketId: string }

const escapeHtml = (text: string) => text.replace(/[&<>"']/g, char => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char] ?? char))

export function renderSupportReplyEmail(mail: SupportReplyMail) {
  const name = mail.name.trim() || 'there'
  const number = String(mail.ticketNumber)
  const url = 'https://vimbre.com/app/help?ticket=' + encodeURIComponent(mail.ticketId)
  const subject = 'Vimbre Support replied to request #' + number
  const textContent = `Hello ${name},

Vimbre Support has replied to your request. Read the reply and continue the conversation in Vimbre:

${url}

Vimbre Support`
  const htmlContent = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escapeHtml(subject)}</title></head><body style="margin:0;padding:0;background:#f3f6fb;color:#0b1424;font-family:Arial,Helvetica,sans-serif"><div style="display:none;max-height:0;overflow:hidden;opacity:0">A reply to your support request</div><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f3f6fb"><tr><td align="center" style="padding:32px 16px"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:600px"><tr><td style="padding:0 4px 22px"><img src="https://vimbre.com/favicon-192.png" alt="" width="40" height="40" style="display:inline-block;width:40px;height:40px;vertical-align:middle;border:0;border-radius:9px"><span style="display:inline-block;vertical-align:middle;margin-left:12px;color:#0b1424;font-size:24px;font-weight:700">Vimbre</span></td></tr><tr><td style="background:#fff;border:1px solid #e0e7f0;border-radius:16px;padding:36px 34px"><p style="margin:0 0 12px;color:#2563eb;font-size:12px;font-weight:700;letter-spacing:1.2px;text-transform:uppercase">Support reply</p><h1 style="margin:0 0 24px;color:#0b1424;font-size:26px;line-height:1.3">${escapeHtml(subject)}</h1><p style="margin:0 0 18px;color:#44566f;font-size:16px;line-height:1.65">Hello ${escapeHtml(name)},</p><p style="margin:0;color:#44566f;font-size:16px;line-height:1.65">We have replied to your request. Read the reply and continue the conversation securely in Vimbre.</p><table role="presentation" cellpadding="0" cellspacing="0" style="margin:30px 0 0"><tr><td bgcolor="#2563eb" style="border-radius:9px"><a href="${escapeHtml(url)}" style="display:inline-block;padding:14px 22px;color:#fff;font-size:15px;font-weight:700;text-decoration:none">View support reply</a></td></tr></table></td></tr><tr><td style="padding:24px 6px;text-align:center;color:#64748b;font-size:12px;line-height:1.6">Vimbre · Work continuity software</td></tr></table></td></tr></table></body></html>`
  return { subject, textContent, htmlContent }
}
