# Instagram Direct AI bot via official Meta API: policies, recent changes, pitfalls (as of Oct 2026)

Context: a Kyrgyz travel agency, LLM (Claude) bot answering Instagram DMs in RU/KY, tour search, lead capture, manager takeover in own admin panel, business also uses the Instagram phone app.
Legend: **[OFFICIAL]** = Meta developer docs/terms; **[VENDOR]** = third-party SaaS/blog (secondary, may be inaccurate); **[ANECDOTAL]** = GitHub issues/forums/individual reports.

## 1. Meta policies on AI/automated bots in Instagram messaging

### Takeaway
No Instagram equivalent of the WhatsApp "general-purpose AI chatbot" ban was found; a business-specific travel assistant is the allowed use case even on WhatsApp. Binding rules for Instagram are: user-initiated conversations only, 24-hour reply window, bot disclosure (legally required for California/Germany users, recommended elsewhere), HUMAN_AGENT tag only for real humans, and Meta Platform Terms data rules.

### Cited Findings
- [OFFICIAL] Messenger Platform policy (covers Instagram Messaging API): "Businesses have up to 24 hours to respond to a user. Messages sent within the 24-hour window may contain promotional content." — [Meta Messenger Platform Policy Overview](https://developers.facebook.com/docs/messenger-platform/policy/policy-overview)
- [OFFICIAL] Disclosure: "Automated chat experiences must disclose that a person is interacting with an automated service: at the beginning of any conversation or message thread, after a significant lapse of time, or when a chat moves from human interaction to automated experience." Example wording "I'm the [Page Name] bot". Policy page frames it as legally required for users in California and Germany, best practice elsewhere. — [Meta Messenger Platform Policy Overview](https://developers.facebook.com/docs/messenger-platform/policy/policy-overview)
- [OFFICIAL] Messenger "automated bots must respond to any and all input ... within 30 seconds" (responsiveness policy, applies to bots marked automated; summary indicates Messenger-specific). — [Meta Messenger Platform Policy Overview](https://developers.facebook.com/docs/messenger-platform/policy/policy-overview)
- [OFFICIAL] The app can only message a user after the user messaged the professional account; 24h to respond; human agents can exceed the window with an appropriate tag. — [Instagram Messaging API docs](https://developers.facebook.com/docs/instagram-platform/instagram-api-with-instagram-login/messaging-api)
- [VENDOR] HUMAN_AGENT tag extends window to 7 days; must be sent by a real human, Meta prohibits it for automated messages; it is the only tag documented for Instagram. — [KeyAPI 24-hour guide 2026](https://www.keyapi.ai/blog/instagram-messaging-api-policy/); [Chatwoot help: Human Agent tag in Instagram/Messenger](https://www.chatwoot.com/hc/user-guide/articles/1745225158-what-is-human-agent-tag-in-instagram-messenger-channel)
  - CONFLICT: an AI summary of Meta's policy overview page stated the Human Agent tag is "Messenger only; not available on Instagram", while the Instagram Messaging API doc says human agents can respond outside 24h with a tag and Chatwoot documents it for Instagram. Treat as: available on Instagram but requires approval of the Human Agent feature in App Review (verify in dashboard).
- [ANECDOTAL] Bug report: Chatwoot fork applied HUMAN_AGENT tag to every outbound Instagram/Messenger message, including bot replies — illustrates exact misuse to avoid. — [GitHub fazer-ai/chatwoot #674](https://github.com/fazer-ai/chatwoot/issues/674)
- [OFFICIAL] Mar 27 2026 changelog: from Apr 27 2026, CONFIRMED_EVENT_UPDATE, ACCOUNT_UPDATE, POST_PURCHASE_UPDATE tags return error 100 (Messenger; migrate to Utility Templates / Marketing Messages API). — [Messenger Platform changelog](https://developers.facebook.com/docs/messenger-platform/changelog)
- [VENDOR/PRESS] WhatsApp Business Solution Terms were changed Oct 2025 to bar "general-purpose" AI chatbots (new users from Oct 15 2025, all users from Jan 15 2026); targets AI providers whose chatbot is the core product (ChatGPT, Copilot, Perplexity); business bots for orders/bookings remain allowed. — [TechCrunch 2025-10-18](https://techcrunch.com/2025/10/18/whatssapp-changes-its-terms-to-bar-general-purpose-chatbots-from-its-platform/); [Dataslayer](https://www.dataslayer.ai/blog/meta-bans-general-purpose-ai-chatbots-on-whatsapp-business)
- [VENDOR] The WhatsApp restriction applies only to the WhatsApp Business Platform; no equivalent for Instagram/Messenger reported. — [Dataslayer](https://www.dataslayer.ai/blog/meta-bans-general-purpose-ai-chatbots-on-whatsapp-business)
- [OFFICIAL] Meta Platform Terms (last updated Feb 3 2026): no AI-specific clauses identified; prohibited: processing data without consent to build user profiles, re-identification, selling/buying Platform Data; sharing only with service providers under written contracts. — [Meta Platform Terms](https://developers.facebook.com/terms/dfc_platform_terms/)
- [VENDOR] Industry guidance: provide human escalation; never claim to be human when user asks. — [KeyAPI](https://www.keyapi.ai/blog/instagram-messaging-api-policy/); [Spur](https://www.spurnow.com/en/blogs/instagram-dm-automation-rules)

### Inferences
- A tour-search/lead bot is a business-specific assistant, outside the WhatsApp ban's target even if Meta extended it; risk is low but should be monitored.
- Sending conversation content to Anthropic (Claude) = sharing Platform Data with a service provider; Platform Terms require a written contract (Anthropic commercial terms/DPA) and disclosure in privacy policy.
- Disclose the bot in the first message (RU and KY) and again after manager-to-bot handback; offer "позвать менеджера" escalation.
- Manager replies sent after 24h must be human-typed and use HUMAN_AGENT; bot must never send outside 24h.

### Gaps
- Could not retrieve verbatim Meta text making human escalation mandatory for Instagram (only vendor sources).
- Instagram Community Guidelines / Platform Policy wording on "promotional content" beyond the 24h window statement not fetched.
- No official Meta statement found confirming or denying future extension of the general-purpose AI chatbot ban to Instagram.

## 2. Conflicts between phone app and API replies

### Takeaway
Business replies from the phone and bot replies coexist in the same thread; API-sent messages appear in the Instagram app, and messages sent from the business account generate echo webhooks with `is_echo: true` (must filter or the bot answers itself; use them to detect manager takeover). Folder/read-state behaviour has specific quirks; Handover Protocol was replaced by Conversation Routing on Instagram (Oct 2025).

### Cited Findings
- [OFFICIAL] Webhook events include `is_echo: true` for messages originating from the professional account; `is_self` also appears for messages to itself. — [Instagram webhooks docs](https://developers.facebook.com/docs/instagram-platform/webhooks)
- [VENDOR] Your own outbound messages arrive as webhooks with `is_echo: true`; filter them or you answer yourself. — [KeyAPI](https://www.keyapi.ai/blog/instagram-messaging-api-policy/)
- [OFFICIAL] Folders: new conversations from followers -> Primary; from non-followers -> Requests; "Only after your app user to respond to a message, using your app, is the conversation moved to the General folder." — [Instagram Messaging API docs](https://developers.facebook.com/documentation/instagram-platform/instagram-api-with-instagram-login/messaging-api)
- [OFFICIAL] "Messages in the Requests folder that have not been active for 30 days will not be returned in API calls." — [Instagram Messaging API docs](https://developers.facebook.com/docs/instagram-platform/instagram-api-with-instagram-login/messaging-api)
- [OFFICIAL] "Webhooks notifications or messages delivered via the API will not be considered as Read in the Instagram app inbox. Only after a reply is sent will a message be considered Read." — [Instagram Messaging API docs](https://developers.facebook.com/documentation/instagram-platform/instagram-api-with-instagram-login/messaging-api)
- [OFFICIAL] Sept 23 2025: typing indicator and `mark_seen` sender actions available for Instagram Direct. — [Messenger changelog](https://developers.facebook.com/docs/messenger-platform/changelog)
- [OFFICIAL] Oct 23 2025: "Meta no longer supports the Handover Protocol for Instagram"; businesses migrated to Conversation Routing. Oct 13 2025: Conversations API `is_owner` field. — [Messenger changelog](https://developers.facebook.com/docs/messenger-platform/changelog)
- [OFFICIAL] Conversation Routing: Meta Business Suite Inbox acts as another app; "if you move a message to the Main folder or respond to a message in a conversation not controlled by the inbox, the inbox takes control of the conversation"; thread control expires after 24h inactivity; only default app can send while idle; `/thread_owner` endpoint shows owner. — [Conversation Routing docs](https://developers.facebook.com/docs/messenger-platform/conversation-routing)
- [OFFICIAL] Sept 10 2025: `message_edit` webhook; Dec 19 2025 / Oct 6 2025: `reply_to` object in webhooks; Dec 2 2025 businesses can send reactions. — [Messenger changelog](https://developers.facebook.com/docs/messenger-platform/changelog)
- [OFFICIAL] Nov 10 2025: professional accounts can message themselves (relevant to `is_self` events). — [Instagram changelog](https://developers.facebook.com/docs/instagram-platform/changelog)

### Inferences
- Design: treat an echo whose `mid` was NOT sent by our backend as "manager replied from phone" -> pause bot for that thread. Store sent `mid`s to distinguish bot echoes from phone echoes.
- If conversation routing is on and a manager replies from the Inbox/app, the Inbox may take thread control and our app may be unable to send until control expires/is passed — test with `/thread_owner` and `is_owner`.
- Read receipts: the phone app will keep showing unread until something replies; bot replies mark it read, which can make managers miss threads — rely on admin panel, not phone unread badges.
- Requests folder: the bot replying via API moves the thread to General; this is expected.

### Gaps
- Official doc explicitly confirming that messages typed in the Instagram mobile app are delivered as echo webhooks to third-party apps (widely relied on by inbox vendors, but not quoted verbatim here).
- Whether Conversation Routing defaults block a third-party app after phone reply on Instagram (doc focuses on Messenger).

## 3. Known bugs/limitations reported 2025–2026

### Takeaway
Main practical failures: no webhooks for real users while the app is in Development mode / lacks Advanced Access; unsupported media (voice, reels/story shares) showing as "not visible due to API limitations"; 60-day token expiry; story-reply content expiring. Rate limits are generous for a single account.

### Cited Findings
- [OFFICIAL] "Apps must be set to Live in the App Dashboard to receive webhook notifications." — [Instagram webhooks docs](https://developers.facebook.com/docs/instagram-platform/webhooks)
- [ANECDOTAL] n8n community: Instagram DM webhooks work only in test mode / for testers. — [n8n community thread](https://community.n8n.io/t/instagram-dms-webhooks-work-only-in-test-mode/176851)
- [ANECDOTAL] Chatwoot v4.1.0 issue: "(#200) App does not have Advanced Access to instagram_manage_messages permission, and recipient user does not have role on app" even with admin role in dev mode. — [GitHub chatwoot #11578](https://github.com/chatwoot/chatwoot/issues/11578)
- [OFFICIAL] Access level: Standard Access suffices if the app serves accounts you own/manage; Advanced Access (App Review) for accounts you don't own. — [Instagram Messaging API docs](https://developers.facebook.com/documentation/instagram-platform/instagram-api-with-instagram-login/messaging-api)
- [OFFICIAL] Webhook retries: retried immediately then with decreasing frequency over 36 hours; dropped after 36h; must deduplicate. Optional mTLS with CN `client.webhooks.fbclientcerts.com`. — [Instagram webhooks docs](https://developers.facebook.com/docs/instagram-platform/webhooks)
- [OFFICIAL] Rate limits: Send API 100 calls/s per IG professional account (text/links/reactions/stickers), 10 calls/s for audio/video; Conversations API 2 calls/s; private replies 750/hour for post/reel comments; platform limit 4800 × impressions per 24h. — [Graph API rate limiting](https://developers.facebook.com/docs/graph-api/overview/rate-limiting/)
- [OFFICIAL] Supported outbound media: audio (aac, m4a, wav, mp4, 25MB), image (png, jpeg, 8MB), video (25MB), PDF (25MB, added Dec 19 2025). No group messaging. Media/posts sent must be owned by the account. — [Instagram Messaging API docs](https://developers.facebook.com/docs/instagram-platform/instagram-api-with-instagram-login/messaging-api); [Instagram changelog](https://developers.facebook.com/docs/instagram-platform/changelog)
- [ANECDOTAL/VENDOR] Reels/story shares displayed as "This message is not visible due to API limitations"; voice messages listed among unsupported/problematic types; story media expires and can't be fetched later; story mention webhooks only from public accounts or followers. — [Zoho community](https://help.zoho.com/portal/de/community/topic/this-message-is-not-visible-due-to-api-limitations-instagram?page=2); [Gorgias FAQ](https://docs.gorgias.com/en-US/instagram-direct-messages-faqs-82034); [Sinch message support](https://developers.sinch.com/docs/conversation/channel-support/instagram/message-support)
- [OFFICIAL] Dec 12 2025: `link_sticker_url` added to story reply webhooks; Oct 30 2025 – Apr 27 2026: legacy `share` attachment replaced by `ig_post` in post-share webhooks (parsers must handle new type). Nov 3 2025 multi-image beta (error 2534068). — [Instagram changelog](https://developers.facebook.com/docs/instagram-platform/changelog); [Messenger changelog](https://developers.facebook.com/docs/messenger-platform/changelog)
- [VENDOR] Long-lived Instagram tokens last 60 days; refresh only when ≥24h old and unexpired via `GET graph.instagram.com/refresh_access_token?grant_type=ig_refresh_token`; lapsed token requires full re-auth. — [Feedframer guide](https://feedframer.com/guides/instagram-long-lived-access-token); [Postzen guide](https://www.postzen.dev/blog/how-to-get-instagram-access-token)
- [ANECDOTAL] A project found tokens were renewed only on send, so idle connections lapsed after 60 days; also needed per-account webhook delivery enablement. — [GitHub PR vvetrov41-lgtm/Vishar-site #865](https://github.com/vvetrov41-lgtm/Vishar-site/pull/865)
- [VENDOR] Automation tools pace sends ~200 DMs/hour to avoid spam flags (vendor heuristic, not Meta rule). — [Tidio/aggregated search results](https://www.tidio.com/blog/instagram-chatbot/); [creatorflow](https://creatorflow.so/blog/instagram-dm-compliance-meta-rules/)
- [OFFICIAL] Jan 30 2026: Page Integrity API exposes status/violations/restrictions via webhook (Pages; useful to monitor restrictions). Oct 21 2025: Moderate Conversations API (block/unblock, move to spam) for Instagram. — [Messenger changelog](https://developers.facebook.com/docs/messenger-platform/changelog)

### Inferences
- For our own single account, Standard Access + app in Live mode should suffice (no App Review for Advanced Access) — but App Live mode still requires privacy policy URL, data deletion URL, business verification as dashboard demands; verify.
- Voice messages from customers (common in KG) are likely to arrive as audio attachment URLs at best; plan for "please write text" fallback and STT if a URL arrives.
- Inbound volume of a travel agency is far below rate limits; spam-flag risk comes mostly from outbound bursts, which the 24h rule already limits.
- Schedule a token refresh job (e.g. every ~50 days) independent of sending.

### Gaps
- No reliable 2025–2026 source quantifying webhook delays or outages; only anecdotal.
- No authoritative report of IG accounts restricted specifically for API bot replies.
- Inbound voice message webhook payload format not confirmed from official docs.

## 4. Local development and testing

### Takeaway
There is no Instagram messaging sandbox; testing uses the real business account plus Instagram accounts that have roles (tester/developer) on the app, with a public HTTPS webhook (tunnel).

### Cited Findings
- [ANECDOTAL] In development mode only accounts added as testers trigger webhooks. — [n8n community](https://community.n8n.io/t/instagram-dms-webhooks-work-only-in-test-mode/176851); [Medium: Setup Meta webhooks for Instagram messaging](https://innocentanyaele.medium.com/setup-meta-webhooks-for-instagram-messaging-and-respond-to-message-4575bc95c7a2)
- [OFFICIAL] Webhook endpoint must handle verification and should verify Meta client cert if mTLS used; retries for 36h. — [Instagram webhooks docs](https://developers.facebook.com/docs/instagram-platform/webhooks)
- [OFFICIAL] Nov 10 2025: professional accounts can message themselves (possible self-test path; arrives with `is_self`). — [Instagram changelog](https://developers.facebook.com/docs/instagram-platform/changelog)

### Inferences
- Use a stable tunnel (ngrok static domain / Cloudflare Tunnel) because Meta's callback URL is configured in the dashboard and changing it each run is painful.
- Keep a separate dev Meta app pointing at the tunnel and prod app at the server, since one app has one callback URL per product.

### Gaps
- No official Meta doc fetched on tunnels or on the "Instagram Tester" role flow for Instagram Login apps; not sourced here.

## 5. Recent changes 2024–2026

### Takeaway
Use the "Instagram API with Instagram Login" (graph.instagram.com) with `instagram_business_*` scopes; Basic Display is dead; Handover Protocol gone for IG; several webhook payload changes in 2025–2026; Graph API v21 expires Jan 2027.

### Cited Findings
- [OFFICIAL] Dec 4 2024: Instagram Basic Display API shut down; all requests return errors. — [Instagram changelog](https://developers.facebook.com/docs/instagram-platform/changelog)
- [OFFICIAL] Sept 17 2024: new scopes `instagram_business_basic`, `instagram_business_manage_messages`, etc.; old `business_*` scope values deprecated Jan 27 2025. — [Instagram changelog](https://developers.facebook.com/docs/instagram-platform/changelog)
- [OFFICIAL] Oct 3 2024: welcome message flows available for Instagram Login. Feb 6 2026: `enable_fb_login` OAuth parameter. — [Instagram changelog](https://developers.facebook.com/docs/instagram-platform/changelog)
- [OFFICIAL] Graph API versions: v21 (Oct 2 2024, until Jan 21 2027), v22 (Jan 21 2025, until May 20 2027), v23 (May 29 2025, until Oct 8 2027), v24 (Oct 8 2025, until Feb 18 2028), v25 (Feb 18 2026, until Jul 29 2028), v26 (Jul 29 2026). — [Graph API changelog](https://developers.facebook.com/docs/graph-api/changelog/)
- [OFFICIAL] Messaging changes: Sept 2025 message_edit webhook, sender actions; Sept 16 2025 Click-to-Instagram ads thread control window; Oct 2025 Handover Protocol sunset for IG, Moderate Conversations API, reply_to; Dec 2025 reactions, PDF attachments; Mar 13 2026 attachment ID for image send; Apr 27 2026 legacy share attachment removed; Apr 27 2026 three message tags return error 100. — [Messenger changelog](https://developers.facebook.com/docs/messenger-platform/changelog); [Instagram changelog](https://developers.facebook.com/docs/instagram-platform/changelog)
- [OFFICIAL] June 22 2026: `is_ai_generated` parameter for content publishing (not messaging). — [Instagram changelog](https://developers.facebook.com/docs/instagram-platform/changelog)

### Inferences
- Pin API version (e.g. v24/v25) explicitly in code and calendar the expiry.
- If the bot is used with Click-to-Instagram ads, the ad's thread-control settings may affect which app answers.

### Gaps
- No 2025–2026 change found that renames `instagram_business_manage_messages` or adds AI-specific messaging restrictions on Instagram.

## 6. Data protection

### Takeaway
Meta Platform Terms (updated Feb 3 2026) require a privacy policy explaining what data is processed and why, a clear deletion mechanism, prompt deletion when no longer needed or on request, no sale of data, written contracts with service providers, and incident reporting.

### Cited Findings
- [OFFICIAL] Privacy policy must "clearly explain, which data, how and for what purposes you Process" and provide "legible and clearly marked" deletion methods. — [Meta Platform Terms](https://developers.facebook.com/terms/dfc_platform_terms/)
- [OFFICIAL] Must "immediately update or delete Platform Data after receiving appropriate request from us or User"; delete when storage "no longer needed for lawful business purposes", when stopping the service, or per law; keep proof of legal retention mandates. — [Meta Platform Terms](https://developers.facebook.com/terms/dfc_platform_terms/)
- [OFFICIAL] Prohibited: profiling without consent, re-identification, selling/buying Platform Data; sharing only with service providers under written contracts, legal requirement, or user authorization. — [Meta Platform Terms](https://developers.facebook.com/terms/dfc_platform_terms/)
- [OFFICIAL] Security incidents must be reported via Meta's form "as soon as possible". — [Meta Platform Terms](https://developers.facebook.com/terms/dfc_platform_terms/)

### Inferences
- Privacy policy should state: we receive IG-scoped ID, username, message text/attachments; purpose (answering, tour search, lead handling); processors (hosting, Anthropic LLM); retention period; how to request deletion (contact + data deletion URL/callback in app settings).
- Kyrgyz Law on Personal Data (personal data processing consent / localisation) may also apply — out of scope here, flag for legal review.

### Gaps
- Exact current requirements of the App Dashboard "Data Deletion Request URL/callback" for Instagram Login apps not fetched.
- Meta's Data Use Checkup / annual review cadence for 2026 not verified.
