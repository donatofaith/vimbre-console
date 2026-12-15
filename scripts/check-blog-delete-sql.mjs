import {readFileSync} from 'node:fs'
import assert from 'node:assert/strict'

const sql=readFileSync(new URL('../supabase/migrations/20261215120000_console_blog_permanent_delete.sql',import.meta.url),'utf8').toLowerCase()
assert.match(sql,/private\.console_request\(\s*'self'\s*,\s*''\s*,\s*0\s*\)/,'Deletion must pass the existing console request gate')
assert.match(sql,/staff_role is distinct from 'owner'/,'Deletion must be restricted to owners')
assert.match(sql,/page = 'blog' and access = 'full'/,'Deletion must require full blog permission')
assert.match(sql,/where id = p_id\s+for update/,'Deletion must lock the target article')
assert.match(sql,/current_revision is distinct from p_revision/,'Deletion must enforce optimistic concurrency')
assert.match(sql,/delete from private\.website_posts/,'Deletion must remove the database article permanently')
assert.match(sql,/website_delete'\s*,\s*'allowed'/,'Successful deletion must be audited')
assert.match(sql,/website_delete'\s*,\s*'denied'/,'Denied deletion must be audited')
assert.match(sql,/grant execute on function public\.console_website_delete\(uuid, integer\) to authenticated/,'Only authenticated users should reach the guarded RPC')
assert.doesNotMatch(sql,/storage\.objects|delete.*blog-images/,'Do not remove potentially shared uploaded images')
console.log('Permanent blog deletion migration checks passed.')
