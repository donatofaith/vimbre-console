Vimbre Console Build Brief

Oct 20, 2026 · @Favour Joshua · Internal admin panel for running Vimbre

The Vimbre Console is the internal tool the founder and staff use to run the business: who joined, who paid, who needs help, what it costs, and what to tell an investor. It is a separate internal product, never part of the customer app, and it never shows what customers write inside Vimbre.

1. What I check every day

Each morning I open one page and answer eight questions without asking anyone. Every page in the Console exists to answer one of them.


| The question | Where I find the answer |
| --- | --- |
| Who joined this week, and did they get started? | Today page, then Companies |
| Who has gone quiet or is about to leave? | Today page, Needs attention list |
| Who needs help now, and who has waited longest? | Support |
| Who paid, whose payment failed, who cancelled? | Billing |
| How much do we bill each month, and is it growing? | Money |
| Is Vimbre really being used to cover for people? | Company health |
| Is AI costing more than it should? | AI costs |
| What do I tell an investor this month? | Investor update |


A good Today page reads like this. Example only, the numbers are made up: "3 new companies this week. 1 trial ends on Friday and nothing has been added yet. 2 support tickets waiting, the oldest for 5 hours. Monthly billing is up. AI cost is within budget."

2. Who can see and do what

Each person sees only what their job needs. Support never sees revenue, Finance never reads tickets, and only the founder manages staff.


| Role | Who it is for | Their main job in the Console |
| --- | --- | --- |
| Owner | The founder | Everything, including staff and access |
| Finance | Whoever handles money | Billing, revenue, forecast, investor numbers |
| Support | Customer support | Answer tickets, help people get into their accounts |
| Customer Success | Onboarding and account care | Help new companies get started, rescue quiet ones |
| Growth | Marketing and sales | Watch signups, draft announcements |
| Engineering | Developers | System status, AI settings, errors and costs |


Access by page. Blank means no access. "Limited" is explained in the cell.


| Page | Owner | Finance | Support | Customer Success | Growth | Engineering |
| --- | --- | --- | --- | --- | --- | --- |
| Today | Full | View | View | View | View | View |
| Companies | Full | View | View | Full (notes, extend a trial) | View, no billing detail | View |
| People | Full |  | View, resend invite, send password reset | View |  | View |
| Billing | Full | Full | Limited: plan and status only | View |  |  |
| Money and forecast | Full | Full |  |  |  |  |
| Investor update | Full | View |  |  |  |  |
| Support | Full |  | Full | View |  | View, bug tickets only |
| Messages to users | Full, everyone |  | Limited: one person, from a ticket | Limited: one company | Limited: drafts only, Owner sends |  |
| Company health and usage | Full |  |  | View | View | View |
| AI costs | Full | View |  |  |  | View |
| AI settings | Full |  |  |  |  | Full |
| Team and access | Full |  |  |  |  |  |
| Activity log | View |  |  |  |  |  |
| Settings | Full | Limited: finance inputs only |  |  |  |  |
| System status | View |  | View |  |  | Full |


Rules

Each person sees only the tiles on Today that match their access.

Only the Owner can add or remove staff, change roles, suspend a customer, delete a company, or message every user.

Nobody can change their own role.

If someone opens a page they are not allowed to see, even by typing the address, they see a plain "You do not have access" message and the attempt is recorded.

3. What staff never see

Customers trust Vimbre with their decisions, notes, tasks, contacts and documents. Nobody on our team reads those through the Console, including the founder. This is the rule that makes Vimbre safe to sell to a company.


| Staff can see | Staff can never see |
| --- | --- |
| Company name, plan, seats, signup date | Decisions and the reasons behind them |
| Person's name, email, role, last sign in | Tasks, notes and handover content |
| How many tasks, decisions and handovers a company created | The text of any of those |
| Support messages the customer chose to send us | External contacts and documents a company stored |
| Billing status and invoices | Anything typed into a record or an AI request |


If Support needs to look inside a customer's account to fix something, that is a later feature that works only with the customer's approval (see section 11). Until then, Support asks the customer for a screenshot.

4. The pages

Today

The page I open first. Eight tiles, each with the number, the change since last week and a small trend line: new companies this week, paying companies, monthly billing, trials ending in 7 days, tickets waiting (and the oldest), weekly active companies, AI cost this month, failed payments. Under the tiles: the Needs attention list, the latest signups and the latest tickets. Each person sees only the tiles their role allows.

Needs attention lists a company or a ticket only when one of these is true. The limits can be changed in Settings.


| Flag | Rule |
| --- | --- |
| Trial about to end, nothing added | Trial ends within 3 days and fewer than 3 tasks or decisions have been added |
| Gone quiet | A paying company where nobody has signed in for 14 days |
| Payment failed | Show how many attempts have failed |
| Ticket running late | A ticket has used 80 percent of the time we promised for the first reply |
| Nearly full | A company uses 90 percent of its seats (a chance to offer a bigger plan) |
| AI cost jump | Today's AI cost is more than double the recent daily average |
| AI errors | AI errors stay above normal for an hour |


A short email with the same tiles and flags reaches the founder at 08:00 each day. One email a day, never more.

Companies

A searchable list: company, plan, status (Trial, Paying, Payment overdue, Cancelled, Suspended), seats used out of the plan limit, signup date, last active, open tickets. Example only: "Northgate Logistics, Growth plan, 14 of 50 seats, last active yesterday, no open tickets."

Opening a company shows its main contact (the HR Admin), plan and billing status, seats, the usage counts from section 5, support tickets, private staff notes, and a timeline of account events such as signup, plan change and trial extension.

Actions: extend a trial (Owner, Customer Success), change plan (Owner, Finance), suspend or reopen (Owner), message this company (Customer Success, Owner).

People

Every customer user: name, email, role in their company (HR Admin, Manager or Employee), company, last sign in. Staff can resend an invitation or send a password reset email (Owner, Support). They cannot see anything the person wrote.

Billing

Every subscription: plan, price, billing period, status, renewal date, trial end, failed payment count, and the reason for cancelling when the customer gave one. The Console reads a copy that the payment provider keeps up to date, so it never holds card details. Refunds and card changes are done in the provider's own dashboard at first, with a button that opens the right customer there.

AI costs

Calls, tokens and cost for each kind of AI task (capture from an email, tidying text, weekly summary, handover draft, asking Vimbre), by model and by company, with cost shown as a share of the money that company pays. Also how often the backup model was used and how often a request failed. The Engineering role chooses models and limits in AI settings, and every change is recorded.

Team and access

Owner only. List staff, invite by email, choose a role, suspend or remove, reset a person's two step sign in. Shows each person's last sign in and role history.

Activity log

Owner only. Every action staff take: who did it, what, when, on which company, person or ticket, and the old and new value where it changed. Nobody can edit or delete an entry.

Settings

Plan names, prices and seat limits (kept the same as the pricing page), trial length, the limits in the Needs attention table, saved replies for support, and the monthly finance inputs in section 8.

System status

Failed reminders, emails that did not send, AI errors, and any scheduled job that did not run. Engineering fixes, Support can look, the Owner sees the summary.

5. Is Vimbre working for a company?

Revenue tells me who pays. These counts tell me who will keep paying. They are counts only, never content, and each company page and the Company health page shows them.


| Signal | What it counts | Why it matters |
| --- | --- | --- |
| Cover moments | Times someone other than the role's owner opened that role record or a handover | The clearest proof Vimbre did its job |
| Decisions logged | Decisions added in the last 30 days | Shows the record is being kept |
| Added to context | Finished tasks saved to the role record | Shows work turning into knowledge |
| Role records filled in | Share of people with at least one responsibility entered | Shows the company finished setting up |
| Tasks done on time | Share of tasks marked done by their due time | Shows whether the reminders help |
| Active people | People who did something in the last 7 days, out of seats used | Shows real adoption, not just signups |
| AI drafts kept | Share of Vimbre AI drafts the user saved rather than discarded | Shows whether the AI is useful |


Getting started. A new company counts as started when, within 14 days, it has created its company, entered a responsibility, logged a decision, invited a teammate and added a finished task to context. The founder confirms this definition before it is built.

Health label (a starting suggestion, the founder confirms the limits):

Healthy: two or more people active in the last 7 days, and at least one decision logged or task added to context in the last 14 days.

Slipping: only one person active, or nothing logged for 14 days.

Quiet: nobody has signed in for 14 days.

The Company health page also shows, for each signup month, how many companies are still active 4, 8 and 12 weeks later.

6. Messages to users

I can write one message and have it appear in the notification tab (the bell) of everyone I choose, with their own name and company in it.

Example only: "Hi {first_name}, we have added reminders to My day. Open any task and choose Remind me to try it." Each person sees their own first name.

Writing it

Title, message, an optional button with a link, and a type: Announcement, Product update, Maintenance, Billing or Personal note.

Name and company fill in automatically: {first_name} and {company_name}. A live preview shows a sample person.

Optional expiry date, after which the message disappears.

Choosing who gets it: everyone, all HR Admins, one plan, one company, one person, or a saved group such as "trials ending this week".

Sending it

Always offer Send a test to me first.

Send now or choose a date and time.

A confirmation shows how many people will receive it. Sending to everyone needs the Owner.

Growth can write drafts only. Customer Success can message one company. Support can message one person from inside their ticket.

A sent history shows who sent it, how many received it and how many opened it.

Email as well. The bell is the default. Email is only for important service notices such as billing, security or planned downtime. Promotional email is not sent until each person has agreed to receive it, so announcements stay in the app until a consent setting exists.

For the programmer. Reuse the existing notification table. A message creates one row per person, in batches by a server function, so a large audience does not time out. A double click must never send twice.

7. Support

A customer asks for help once, and our reply reaches them where they will see it. Nobody should have to say "I already told you".

How a ticket travels

The customer sends a message from the Help button in the app or from the contact form on the website. A ticket is created with their company and name attached.

It lands in the shared inbox as New. Support picks it up, which makes it Open and assigns it.

Support replies. The customer gets an email from support@ and a notification in the app. Their answer comes back into the same ticket.

When the problem is fixed the ticket is marked Resolved. If the customer replies again it reopens.

What a ticket holds: number, company, person, subject, category (Billing, How do I, Bug, Feature idea, Other), priority, status (New, Open, Waiting on customer, Resolved), who it is assigned to, the full message thread, private notes for staff, and tags.

Helpers: saved replies for common questions, a warning when a ticket is close to missing the first reply time, and a note on the ticket for bugs that Engineering can see.

What Support sees about the customer: company, plan, name, email, role and account status. Never anything the customer has recorded in Vimbre.

Email into support@. At the moment mail to support@ is forwarded to a personal inbox. Turning that mail into tickets needs an inbound mail handler, so the first version creates tickets only from the in app Help form and the website form. Email into tickets is a later step.

8. The money numbers, in plain words

Every figure shows its plain name first, with the finance term beside it in smaller text, because investors will use the finance term. All amounts are in pounds, without VAT. The Console works them out once a day and stores the result, so a number does not change when I look at it twice.


| Figure | In plain words | How to work it out |
| --- | --- | --- |
| Monthly billing (MRR) | What we bill each month from paying companies | Add up the monthly price of every paying subscription. A yearly plan counts as its price divided by 12. Trials and unpaid subscriptions are not counted. |
| Yearly run rate (ARR) | Monthly billing projected over a year | Monthly billing times 12 |
| New billing | Monthly billing added by companies that started paying this month | Add up the monthly price of newly paying companies |
| Billing from upgrades and downgrades | Change from existing companies moving plan | Upgrades add, downgrades subtract |
| Lost billing | Monthly billing lost from cancellations and failed payments we could not recover | Add up the monthly price of those companies |
| Companies lost (churn) | Share of paying companies who left this month | Companies that cancelled divided by paying companies at the start of the month |
| Billing kept from last month's customers | Whether the companies we already had are worth more or less than before | Their billing now divided by their billing a month ago, counting upgrades and losses but not new companies |
| Average per paying company | A typical company's monthly bill | Monthly billing divided by paying companies |
| Trial to paid | How many trials turn into customers | Companies that started paying divided by trials that ended in the period |
| Margin after AI costs | What is left after paying for AI | (Billing minus AI cost minus other direct costs entered by hand) divided by billing |
| Months of cash left (runway) | How long the money lasts | Cash balance divided by the average monthly spend over the last 3 months |


Show later, once there are at least 3 months of paying customers: cost to win a customer (marketing spend divided by new paying companies) and customer lifetime value (average per paying company, times margin, divided by monthly company loss). Showing them too early gives investors numbers that cannot be defended.

Entered by hand each month by Finance or the Owner: cash balance, other monthly costs and marketing spend. The Console cannot know these, so they are marked "entered by hand" wherever they feed a figure.

Dates and time. Calculated on UTC dates and shown in Europe/London.

9. Forecast and investor update

Forecast. A 12 month view of monthly billing in three versions: Cautious, Expected and Ambitious. I can change four assumptions: new paying companies per month, share of companies lost each month, average monthly price, and share moving to a bigger plan. They start filled from the last 3 months of real numbers. The chart shows real figures as a solid line and the forecast as a dashed line, labelled "Projection, not a promise", with the assumptions printed beneath it. Months of cash left comes from the hand entered finance inputs.

Investor update page. One page I can open before a call or share afterwards. For the last 12 months it shows monthly billing, yearly run rate, growth from the month before, paying companies, new and lost companies, billing kept from last month's customers, margin after AI costs, companies that finished getting started, how many companies from each signup month are still active, and months of cash left.

Beside the numbers is a monthly update draft: a few plain sentences written by Vimbre AI using only the numbers on the page, which I edit before sending. For example: "In October, monthly billing moved from [last month] to [this month]. [N] companies started paying and [N] left. The main thing we learned was [I write this]." It never invents a number and never writes the lesson for me.

Around it:

Every figure links to its plain definition from section 8.

Anything estimated or entered by hand is marked.

A share button makes a read only link that expires and can be switched off.

Export to PDF and to a spreadsheet file.

10. For the programmer: safety, data and tests

Safety

Build the Console as its own app on its own address (for example admin.vimbre.com) and its own Vercel project. A customer must never reach it by changing a link.

Staff live in their own table, linked to the sign in account. A customer account can never become a staff account by accident.

Two step sign in is required for every staff member. Sessions end after 30 minutes without activity. Invitations expire after 48 hours.

The service key never reaches the browser. The Console talks to server functions (Supabase edge functions), and each one checks the staff member's role on every request. Hiding a menu item is not security.

Every new table has row level security. One shared function checks the staff role and permission.

The database role used by the Console has no read access to customer content tables (decisions, tasks, notes, role records, external contacts, documents). Console pages use views and functions that return only the counts and details listed in section 3.

Rate limit sign in attempts and sensitive actions. The activity log is append only.

Data to add (names are suggestions, additive only, do not change existing customer tables)

Staff: staff_members, staff_permissions, staff_activity_log

Support: support_tickets, ticket_messages, ticket_notes, saved_replies

Messages: broadcasts, plus a broadcast id on notification rows

Companies: company_notes (private to staff)

Billing: subscriptions, invoices and plans, kept up to date by the payment provider's webhooks

Numbers: metrics_daily (every figure by date), finance_inputs (by month), forecast_scenarios

Sharing: share_links (investor page, expiry date, switched off flag)

Look and feel. Use the Vimbre brand tokens and logo pack. The Console is calmer and denser than the public site: navy sidebar, light page background, white cards, clear tables, a small "Console" label beside the logo and a coloured badge when not in the live environment. Charts are simple lines and bars with plain labels, readable by colour blind users. Copy rules still apply: plain words, no dashes or hyphens in visible text. It must be readable on a phone, because I will check it there first.

Done when

☐ A staff member cannot reach any page until two step sign in is set up.

☐ For every role and every page in section 2, a test confirms the allowed pages open and the blocked pages and their server functions refuse the request and log the attempt.

☐ A test calls every Console endpoint and confirms no customer content field is ever returned.

☐ Monthly billing, yearly run rate, companies lost and billing kept from last month's customers match a hand calculation on test data.

☐ A message to 1,000 test users creates exactly one notification each, fills in names correctly, and cannot be sent twice by a double click.

☐ Test sends, scheduled sends and expiry dates work.

☐ A ticket from the in app Help form appears in the inbox, a reply reaches the customer by email and in the app, and their answer lands in the same ticket.

☐ Every staff action appears in the activity log and cannot be edited.

☐ The 08:00 email arrives once a day with the right numbers.

☐ Today is readable on a phone with no sideways scrolling.

11. Build order and decisions for the founder

Build in three stages. Ship each one before starting the next, because the forecast and investor pages mean little until there are paying customers.


| Stage | What ships | Why in this order |
| --- | --- | --- |
| 1. Run the business | Staff sign in with roles, Today, Companies, People, Billing, Support, Messages to users, Activity log | I can see who joins, answer customers and message everyone |
| 2. Understand the business | Money, Forecast, Company health, AI costs, Needs attention flags, the 08:00 email | I can make decisions with numbers |
| 3. Tell the story | Investor update, customer approved access for Support, custom roles, email turned into tickets | I can report to investors and grow the team safely |


Decisions only the founder can make

Payment provider. This brief assumes Stripe, billing in pounds. Confirm.

Trial. Is there a free trial, and how many days?

First reply time. How quickly do we promise to answer a ticket (for example one working day)?

First staff. Who joins first, and with which role?

Marketing consent. How people agree to promotional messages. Until decided, announcements stay in the app.

What counts as started. Confirm the five steps in section 5 and the health limits.

Data protection. Customers' records are their data and Vimbre looks after them for them. Ask a data protection adviser to check the privacy policy, customer terms and staff access rules before selling to larger companies.

