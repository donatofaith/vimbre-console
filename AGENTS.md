# Vimbre Console development rules

Read docs/build-brief.md, docs/architecture.md and PROJECT_NOTES.md before changing the Console.

- Write concise copy for staff doing their work. Use clear page names, direct actions, useful empty states and specific errors. No developer explanations, generic filler, repeated introductions or repeated Example labels in the interface.
- Follow the client's Console brief and exact page permission matrix. This is a separate staff app, not a customer dashboard. Workspace Super admin is not Console Owner.
- Never return customer decisions, reasons, tasks, notes, handovers, external contacts, document content or AI prompts. Only approved account metadata and aggregate counts may cross the Console boundary.
- No customer account becomes staff through signup, user metadata or a workspace role. Staff membership requires explicit trusted provisioning. Do not guess the first Owner or grant staff access to a real person without the operator naming them.
- Require verified staff membership, MFA and a live, non-expired Console session on the server. Hiding navigation is not authorization.
- Keep the query role unable to select customer content tables. Browser and Edge Function must not use service-role credentials for Console reads.
- Staff activity is append only. Log denied access without rolling the log back. Audit inputs must never contain customer content, passwords, factors or session secrets.
- Use supplied logo files and brand tokens. Keep the logo small, deep blue frame and sidebar around a calm solid work area with white panels, 12px corners and bright blue only for actions, links and selection (tokens in src/theme.css, loaded last), generous spacing, distinct icons, collapsible desktop sidebar and independent mobile menu. Phone layouts must have labels and no horizontal overflow.
- No dashes/hyphens in visible copy. No fabricated statistics, graphs, billing status, testimonials or working-feature claims. Label unavailable financial data honestly rather than showing invented zeroes.
- Respect reduced motion, visible focus, semantic headings, keyboard controls and at least 44px touch targets. Heading letter spacing no tighter than -0.01em; smaller text uses 0.
- Stage 1 first, then Stage 2, then Stage 3. Record blocked external dependencies in docs, not implementation commentary in the product.
- Scope privilege changes, sends and destructive actions carefully. No outbound message unless explicitly authorized. Never commit secrets.
