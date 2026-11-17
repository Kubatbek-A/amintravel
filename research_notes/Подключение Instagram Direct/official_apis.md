# Official Meta APIs for Instagram Direct messaging (as of October 2026)

Research date: 2026-10-06. All sources are official Meta developer docs unless marked **[UNVERIFIED, third-party]**. Note: Meta is moving docs from `developers.facebook.com/docs/...` to `developers.facebook.com/documentation/...`; both URL forms resolve today.

## 1. Which official API variants exist, their requirements, and which is recommended

### Takeaway
There are two official ways: **Instagram API with Instagram Login** ("Business Login for Instagram", host `graph.instagram.com`, no Facebook Page needed, launched in 2024) and **Instagram API with Facebook Login for Business** (host `graph.facebook.com`, messaging "via Messenger Platform", needs a linked Facebook Page). For a DM bot plus an admin panel for a single agency account, the Instagram Login variant is simpler and fully supports messaging. Facebook Login is only needed for extras such as hashtag search, product tagging or partnership ads, or if the agency already runs through a Page or Meta Business Suite setup.

### Cited Findings
- **Instagram API with Business Login for Instagram**: for "Instagram professional accounts" of businesses and creators with an Instagram-only presence. No Facebook Page is required. The token type is "Instagram User" and the base URL is `graph.instagram.com`. Messaging is supported directly through the API. Missing features: hashtag search, product tagging and partnership ads — [Overview](https://developers.facebook.com/docs/instagram-platform/overview)
- **Instagram API with Facebook Login for Business**: the professional account must be "linked to a Facebook Page". The token type is "Facebook User or Page" and the base URL is `graph.facebook.com`. Messaging is "via Messenger Platform" — [Overview](https://developers.facebook.com/docs/instagram-platform/overview)
- On June 23, 2024 Meta launched the new Instagram API with Instagram Login. It removed the Facebook Page requirement, added new permissions such as `instagram_business_manage_messages`, and is hosted on `graph.instagram.com` — [Messenger Platform changelog](https://developers.facebook.com/docs/messenger-platform/changelog)
- The Messenger Platform (Facebook Login) variant requires "An Instagram professional account" and "A Facebook Page connected to that account". The developer needs at least "Moderate" task access on the Page — [Messenger Platform Instagram, Get Started](https://developers.facebook.com/docs/messenger-platform/instagram/get-started)
- Both variants serve "businesses and creators", so both Business and Creator professional accounts are covered — [Overview](https://developers.facebook.com/docs/instagram-platform/overview). The Messenger Platform Get Started page says only "professional account" and does not single out Creator accounts — [Get Started](https://developers.facebook.com/docs/messenger-platform/instagram/get-started)
- Access levels on the Instagram Login variant: **Standard Access** if the app only serves accounts you own or manage, **Advanced Access** for accounts you don't own or manage — [Messaging API](https://developers.facebook.com/docs/instagram-platform/instagram-api-with-instagram-login/messaging-api); [Business Login](https://developers.facebook.com/docs/instagram-platform/instagram-api-with-instagram-login/business-login)
- The webhooks guide says the app must be **"Live"** in the App Dashboard and that Advanced Access is required to receive webhooks — [Webhooks](https://developers.facebook.com/docs/instagram-platform/webhooks)
- On the Messenger Platform variant: "Apps with Standard Access can only send messages to people that have a role on the app" — [Send a message (Messenger Platform IG)](https://developers.facebook.com/docs/messenger-platform/instagram/features/send-message)
- The Human Agent feature needs App Review and **Business Verification** — [Human Agent feature reference](https://developers.facebook.com/docs/features-reference/human-agent)

### Inferences
- Even though the agency owns its own Instagram account (which fits Standard Access), the webhooks page says Advanced Access and Live mode are needed for webhook delivery. In practice, plan for App Review with a screencast, plus Business Verification for HUMAN_AGENT. A Meta Business Portfolio is effectively needed because Business Verification is done on a business portfolio. The docs fetched here do not state this explicitly; see Gaps.
- Recommended choice: Instagram Login. It needs no Page, has one token per IG account, and supports DMs, webhooks, ice breakers and private replies.

### Gaps
- No official statement was found that a Meta Business Portfolio is mandatory for Instagram Login messaging. It is implied only through Business Verification (needed for Human Agent and possibly Advanced Access).
- It is unclear whether Standard Access plus Development mode still delivers webhooks for app-role testers. The webhooks page says Advanced Access is required, while the messaging pages describe testers with roles.

## 2. Exact permissions and scopes

### Takeaway
- Instagram Login: `instagram_business_basic` + `instagram_business_manage_messages` (+ `instagram_business_manage_comments` for private replies to comments).
- Facebook Login / Messenger Platform: `instagram_basic` + `instagram_manage_messages` + `pages_manage_metadata` (+ `pages_show_list`, `pages_read_engagement`, and `instagram_manage_comments` for private replies).
- `pages_messaging` is a Facebook Messenger permission and is not listed for Instagram.

### Cited Findings
- Instagram Login scopes: `instagram_business_basic`, `instagram_business_content_publish`, `instagram_business_manage_messages`, `instagram_business_manage_comments`. The old scope names (`business_basic`, `business_manage_messages`, etc.) were deprecated and stopped working after **January 27, 2025** — [Business Login](https://developers.facebook.com/docs/instagram-platform/instagram-api-with-instagram-login/business-login)
- Sending messages with Instagram Login needs `instagram_business_basic` and `instagram_business_manage_messages` — [Messaging API](https://developers.facebook.com/docs/instagram-platform/instagram-api-with-instagram-login/messaging-api)
- Facebook Login permissions: `instagram_basic`, `instagram_content_publish`, `instagram_manage_comments`, `instagram_manage_insights`, `instagram_manage_messages`, `pages_show_list`, `pages_read_engagement`, plus the "Human Agent" feature and "Instagram Public Content Access" — [Overview](https://developers.facebook.com/docs/instagram-platform/overview)
- The Messenger Platform IG login flow requires `instagram_basic`, `instagram_manage_messages` and `pages_manage_metadata`. The Page access token must include `instagram_manage_messages` — [Get Started](https://developers.facebook.com/docs/messenger-platform/instagram/get-started)
- Sending via the Messenger Platform uses a Page access token from someone who has the `MESSAGE` task on the linked Page — [Send a message](https://developers.facebook.com/docs/messenger-platform/instagram/features/send-message)
- Private replies:
  - Instagram Login: `instagram_business_basic` + `instagram_business_manage_comments`
  - Facebook Login: `instagram_basic`, `instagram_manage_comments`, `pages_read_engagement`
  - Source: [Private Replies](https://developers.facebook.com/docs/instagram-platform/private-replies)
- The "Human Agent" feature is listed for **both** configurations — [Overview](https://developers.facebook.com/docs/instagram-platform/overview)

### Inferences
- For our bot on the Instagram Login variant, request `instagram_business_basic` and `instagram_business_manage_messages`. Add `instagram_business_manage_comments` for comment-to-DM flows, and the Human Agent feature for 7-day manager replies.

### Gaps
- No single official page found listing which permissions need Advanced Access versus Standard Access for Instagram Login. The general rule applies: Advanced Access for accounts you don't own or manage.

## 3. Webhooks: fields, verification, signature, retries, HTTPS

### Takeaway
Subscribe the app to `messages` (plus `message_echoes`, `message_reactions`, `messaging_seen`, `messaging_postbacks`, `messaging_referral`, and optionally `messaging_handover`/`standby`). Then subscribe each account through `POST /me/subscribed_apps`. Verify the GET challenge with `hub.verify_token`, validate `X-Hub-Signature-256` (HMAC-SHA256 with the app secret), and always return 200. Meta retries for 36 hours, so deduplicate by `mid`. The endpoint must be HTTPS with a valid CA certificate; self-signed certificates are rejected.

### Cited Findings
- Messaging webhook fields: `messages`, `message_echoes`, `message_reactions`, `messaging_seen`, `messaging_referral`, `messaging_handover`, `messaging_postbacks`, `messaging_optins`, `messaging_policy_enforcement`. Other fields: `comments`, `live_comments`, `mentions`, `story_insights`, `standby`, `response_feedback` — [Webhooks](https://developers.facebook.com/docs/instagram-platform/webhooks)
- The webhooks page has a table, "Subscribe to webhook fields", showing which fields are available for three setups: Instagram Login permissions, Facebook Login permissions, and Messenger Platform permissions. `message_echoes` appears there with permission requirements that differ by login type — [Webhooks](https://developers.facebook.com/docs/instagram-platform/webhooks)
- The Messaging API page for Instagram Login lists these subscriptions: `messages`, `messaging_optins`, `messaging_postbacks`, `messaging_reactions`, `messaging_referrals`, `messaging_seen` — [Messaging API](https://developers.facebook.com/docs/instagram-platform/instagram-api-with-instagram-login/messaging-api). Note: the naming differs from the webhooks page (`message_reactions`/`messaging_referral`). Use the names shown in the App Dashboard.
- Verification: Meta sends a GET with `hub.mode=subscribe`, `hub.challenge` and `hub.verify_token`. You must echo back `hub.challenge` — [Webhooks](https://developers.facebook.com/docs/instagram-platform/webhooks)
- Security: payloads carry an `X-Hub-Signature-256` header, a SHA256 signature made with the app's App Secret (App settings > Basic) — [Webhooks](https://developers.facebook.com/docs/instagram-platform/webhooks)
- Requirements: a valid HTTPS endpoint with a proper TLS/SSL certificate (self-signed is not supported), the app set to Live, and Advanced Access. The account must be public for comment and mention notifications — [Webhooks](https://developers.facebook.com/docs/instagram-platform/webhooks)
- Per-account subscription: `POST /me/subscribed_apps` with `subscribed_fields=<comma list>` returns `{"success": true}` — [Webhooks](https://developers.facebook.com/docs/instagram-platform/webhooks)
- Delivery and retries: "Your endpoint should respond to all Event Notifications with 200 OK HTTPS". Meta batches up to 1000 updates per request. Failed deliveries are retried "immediately, then … a few more times with decreasing frequency over the next 36 hours. Your server should handle deduplication." — [Webhooks](https://developers.facebook.com/docs/instagram-platform/webhooks)
- Payload flags:
  - `is_echo` (a message sent by your app user)
  - `is_deleted`, `is_unsupported`, `is_self`
  - `quick_reply.payload`, `reply_to` (inline or story replies)
  - `message_reactions` (react/unreact, emoji), `messaging_seen` (`read.mid`)
  - `postback` (ice breaker or CTA buttons), `messaging_referral` (`ig.me` links with `ref`/`source`/`type`)
  - `message_edit` (with `num_edit`)
  - Source: [Webhook examples](https://developers.facebook.com/docs/instagram-platform/webhooks/examples)
- **[UNVERIFIED, third-party]** Instagram Login webhooks are signed with the *Instagram app secret* (shown in the Instagram product settings), not the main Meta app secret, and accounts subscribe through `graph.instagram.com/{ig-user-id}/subscribed_apps` — [GitHub PR in third-party repo](https://github.com/lapizz-taz/ecom/pull/4). The official page only says "your app's App Secret".

### Inferences
- In NestJS, signature checks need the raw request body (for example `rawBody: true`). Hetzner needs a domain plus a Let's Encrypt certificate. Make the handler idempotent and keyed by `mid`, because of retries and batching.
- If signature checks fail with the Meta app secret, try the Instagram app secret (third-party report above).

### Gaps
- The official doc fetched here does not state a response timeout in seconds.

## 4. Messaging rules: 24-hour window, HUMAN_AGENT, other tags, private replies

### Takeaway
Replies are free-form within **24 hours** of the user's last message. A **human** manager can reply for up to **7 days** with the `HUMAN_AGENT` tag. This needs the Human Agent feature (App Review + Business Verification), and the tag must not be used for automated or bot messages. The Messenger tags `ACCOUNT_UPDATE`, `CONFIRMED_EVENT_UPDATE` and `POST_PURCHASE_UPDATE` have been dead since April 27, 2026. Outside the window, the business cannot message the user; the user must write first. Comment-to-DM works through Private Replies: one reply per comment, within 7 days.

### Cited Findings
- "Your app has 24 hours to respond to any message sent from an Instagram user to your app user." When a human agent needs more time, the app can tag the response so it can be sent outside the 24-hour window — [Messaging API](https://developers.facebook.com/docs/instagram-platform/instagram-api-with-instagram-login/messaging-api)
- Human Agent feature: lets live agents reply to user messages with the `human_agent` tag for up to **7 days** after the user's message. Allowed use: "Providing live agent support for cases where user questions cannot be resolved within the standard messaging window". **App Review** and **Business Verification** are required — [Human Agent feature](https://developers.facebook.com/docs/features-reference/human-agent)
- On June 2, 2021 the Human Agent tag became generally available on Messenger **and Instagram** (7 days) — [Messenger changelog](https://developers.facebook.com/docs/messenger-platform/changelog)
- Policy: "Businesses have up to 24 hours to respond to a user". Some message tags exist only on the Messenger Platform and not on the IG Messaging API. Automated chat experiences must disclose that the user is talking to an automated service where the law requires it — [Messenger Platform and IG Messaging API policy](https://developers.facebook.com/documentation/business-messaging/messenger-platform/policy)
  - Caveat: my automated page extraction summarised the policy as "Human Agent not available for Instagram". That **contradicts** the Overview page (Human Agent listed for both IG configurations) and the 2021 changelog. Treat Human Agent as available on IG and recheck the policy page by hand.
- Deprecated tags: "Effective April 27, 2026 all API requests containing the deprecated Message Tags CONFIRMED_EVENT_UPDATE, ACCOUNT_UPDATE, and POST_PURCHASE_UPDATE will receive error code 100". The replacements are Utility Templates or the Marketing Messages API (changelog entry of March 27, 2026) — [Messenger changelog](https://developers.facebook.com/docs/messenger-platform/changelog)
- Private Replies:
  - Send within **7 days** of the comment; Live comments only during the broadcast.
  - **One message per comment**. Follow-ups need the user to reply, then fall under the 24-hour window.
  - Request: `POST /<IG_ID>/messages` with `recipient: {comment_id}`.
  - Applies to posts, reels, stories, Live and ad posts.
  - Source: [Private Replies](https://developers.facebook.com/docs/instagram-platform/private-replies)
- Since September 13, 2021, Private Replies no longer use the Human Agent tag — [Messenger changelog](https://developers.facebook.com/docs/messenger-platform/changelog)
- Messages in the Requests folder that have not been active for 30 days are not returned by the API — [Messaging API](https://developers.facebook.com/docs/instagram-platform/instagram-api-with-instagram-login/messaging-api)

### Inferences
- The bot must answer only within 24 hours. The admin panel should show a countdown and, after 24 hours, allow sending only by a human with `tag: HUMAN_AGENT` (body roughly `"messaging_type":"MESSAGE_TAG","tag":"HUMAN_AGENT"`), up to 7 days. After 7 days, sending is blocked.

### Gaps
- The exact JSON for the human agent tag on `graph.instagram.com` was not on the page I fetched. Verify on the Human Agent page in the Instagram Platform docs.
- I did not verify whether Utility or Marketing templates work on Instagram; they appear to be Messenger-only.

## 5. Supported message types and limits (in and out)

### Takeaway
- Outgoing: text (up to 1000 bytes UTF-8), images (png/jpeg up to 8 MB, up to 10 per message), audio (aac/m4a/wav/mp4 up to 25 MB), video (mp4/ogg/avi/mov/webm up to 25 MB), PDF (25 MB), heart sticker, reactions, shares of your own posts, replies to a specific message, templates, quick replies, ice breakers (max 4) and persistent menu.
- Incoming: text, `image` (including gif/sticker), `audio`, `video`, `file`, `ig_post`, `ig_reel`/`reel`, `story_mention`, story replies, reactions, edits and deletes.

### Cited Findings
- Outgoing types (Instagram Login): text (UTF-8, max **1000 bytes**), images (up to 10 per message), audio, video, files, heart sticker (`like_heart`), emoji reactions, published posts owned by the sender, links, templates — [Messaging API](https://developers.facebook.com/docs/instagram-platform/instagram-api-with-instagram-login/messaging-api)
- Media limits:

  | Type | Formats | Max size |
  |---|---|---|
  | Audio | aac, m4a, wav, mp4 | 25 MB |
  | Image | png, jpeg | 8 MB |
  | Video | mp4, ogg, avi, mov, webm | 25 MB |
  | File | pdf | 25 MB |

  Source: [Messaging API](https://developers.facebook.com/docs/instagram-platform/instagram-api-with-instagram-login/messaging-api)
- Request body examples: text uses `"message":{"text":"..."}`; an attachment uses `"message":{"attachment":{"type":"audio|image|video|file","payload":{"url":"<URL>"}}}`. The endpoint is `POST graph.instagram.com/v25.0/<IG_ID>/messages` (or `/me/messages`) — [Messaging API](https://developers.facebook.com/docs/instagram-platform/instagram-api-with-instagram-login/messaging-api)
- On the Messenger Platform variant: "Text message must be less than 1000 characters" (1000 bytes) — [Send a message](https://developers.facebook.com/docs/messenger-platform/instagram/features/send-message)
- Limitations:
  - The app user must own any shared media.
  - **No group messaging**; one customer per conversation.
  - Inbox folders are not supported through the API.
  - Messages are not marked read in the native app until a reply is sent.
  - A share in the webhook includes only the URL.
  - Source: [Messaging API](https://developers.facebook.com/docs/instagram-platform/instagram-api-with-instagram-login/messaging-api)
- Incoming attachment types: `audio`, `file`, `image` (image, gif or sticker), `video`, `share` (legacy), `ig_post`, `story_mention`, `ig_reel`, `reel`, `story`, `ig_story`, `media`. The payload shape is `attachments[{type, payload:{url}}]` — [Webhook examples](https://developers.facebook.com/docs/instagram-platform/webhooks/examples)
- Changelog of changes affecting types:
  - Jun 11, 2024: `ig_reel`/`reel` attachments added.
  - Oct 30, 2025: `ig_post` added; `share` deprecated as of Feb 1, 2026.
  - Apr 27, 2026: `share` removed from payloads.
  - Nov 3, 2025: multi-image sending (beta, gradual rollout).
  - Dec 2, 2025: businesses can react to messages and edit or remove their reactions.
  - Dec 19, 2025: sending PDFs; the Message Replies API (`reply_to`).
  - Mar 13, 2026: images can be sent by **attachment ID**, which fixes upload timeouts.
  - Source: [Messenger changelog](https://developers.facebook.com/docs/messenger-platform/changelog)
- Ice breakers: `/me/messenger_profile` with `platform: "instagram"`, max **4** questions, needs `instagram_business_basic` + `instagram_business_manage_messages` — [Ice Breakers](https://developers.facebook.com/docs/instagram-platform/instagram-api-with-instagram-login/messaging-api/ice-breakers)
- Persistent Menu became available for Instagram Messaging on Nov 9, 2022. Generic Templates became available for Instagram on Jun 22, 2021 — [Messenger changelog](https://developers.facebook.com/docs/messenger-platform/changelog)
- The Instagram Messaging docs list these features: ice breakers, quick replies, generic and button templates, product templates, persistent menu, private replies, conversation routing and handover, human agent escalation, story mentions, sender actions, attachment uploads, user profile — [Instagram Messaging (Business Messaging)](https://developers.facebook.com/documentation/business-messaging/instagram-messaging)

### Inferences
- Incoming voice notes almost certainly arrive as `type: "audio"` with a CDN URL. Download them promptly, because CDN URLs are typically signed and expiring. Then transcribe them, for example with Whisper.

### Gaps
- **No official statement found on the container or codec of incoming voice messages** (for example mp4/aac vs ogg/opus), or on how long attachment URLs stay valid. Test empirically.
- I did not confirm whether every template type (button or product) works on the Instagram Login host versus only the Messenger Platform variant.

## 6. Rate limits

### Takeaway
All limits are per Instagram professional account: Send API 100 calls/s for text, links, reactions and stickers; 10 calls/s for audio and video; Conversations API 2 calls/s; private replies 750/hour for posts and reels.

### Cited Findings
- Conversations API: 2 calls per second per IG professional account.
- Send API: 100 calls per second per account for text, links, reactions and stickers; 10 calls per second for audio or video.
- Private Replies: 750 calls per hour per account for post and reel comments.
- The general Instagram Platform limit is "Calls within 24 hours = 4800 * Number of Impressions".
- Source: [Graph API Rate Limiting](https://developers.facebook.com/docs/graph-api/overview/rate-limiting)
- Private replies to Live comments: 100 calls/s — **[UNVERIFIED, third-party]** search snippet, seen in aggregated results, e.g. [conferbot](https://www.conferbot.com/limits/instagram)

### Inferences
- These limits are irrelevant at a travel agency's volume. The 2 calls/s Conversations limit matters only if the admin panel backfills history by polling. Prefer storing webhook events.

### Gaps
- None material.

## 7. Access tokens: types, lifetimes and refresh

### Takeaway
- Instagram Login: short-lived Instagram User token (1 hour), exchanged for a long-lived token (60 days). Refresh it before expiry (it must be at least 24 hours old and still valid); an expired token requires re-login.
- Facebook Login: Page access token. A Page token derived from a long-lived user token does not expire. This fact comes from general Graph API knowledge and was not re-fetched here.

### Cited Findings
- OAuth endpoints for Instagram Login:
  - `https://www.instagram.com/oauth/authorize`
  - `https://api.instagram.com/oauth/access_token` (code to short-lived token)
  - `https://graph.instagram.com/access_token` (`grant_type=ig_exchange_token`, long-lived token, 60 days)
  - `https://graph.instagram.com/refresh_access_token` (`grant_type=ig_refresh_token`)
  - Source: [Business Login](https://developers.facebook.com/docs/instagram-platform/instagram-api-with-instagram-login/business-login)
- Refresh conditions: the token is at least 24 hours old, is still valid, and the user granted `instagram_business_basic`. Tokens left unrefreshed for 60 days cannot be refreshed — [Business Login](https://developers.facebook.com/docs/instagram-platform/instagram-api-with-instagram-login/business-login)
- Short-lived tokens last one hour and long-lived tokens 60 days. Exchange calls must be made server-side with `client_secret`; the response includes `expires_in` — [Access token reference](https://developers.facebook.com/docs/instagram-platform/reference/access_token)

### Inferences
- Run a cron job (for example weekly) that calls `refresh_access_token` and stores the new token and expiry. Alert admins if a refresh fails, because the account owner then has to log in again.

### Gaps
- I did not re-verify on an official page that Page tokens never expire for the Facebook Login path.

## 8. Echoes of messages sent from the phone, and the "Allow access to messages" toggle

### Takeaway
Webhooks carry `is_echo` for messages sent by the business, and a `message_echoes` field exists. The docs do not say explicitly whether replies typed in the Instagram mobile app are echoed; this is likely but must be tested. The "Allow access to messages" toggle (Connected tools) is officially required for the Messenger Platform / Facebook Login path. The Instagram Login docs I read don't mention it.

### Cited Findings
- `is_echo` marks "message sent by your app user" — [Webhook examples](https://developers.facebook.com/docs/instagram-platform/webhooks/examples)
- `message_echoes` is a subscribable field — [Webhooks](https://developers.facebook.com/docs/instagram-platform/webhooks)
- Since Graph API v12.0 (Sept 14, 2021), message echo webhooks include the app ID for responses sent from Facebook Page Inbox, so the sender app can be told apart — [Messenger changelog](https://developers.facebook.com/docs/messenger-platform/changelog)
- Facebook Login path: users must enable "Instagram Settings > Messages and story replies > Message controls > Connected Tools > toggle Allow Access to Messages" — [Get Started (Messenger Platform IG)](https://developers.facebook.com/docs/messenger-platform/instagram/get-started)
- The Instagram Login Webhooks and Messaging pages do not mention the toggle — [Webhooks](https://developers.facebook.com/docs/instagram-platform/webhooks); [Messaging API](https://developers.facebook.com/docs/instagram-platform/instagram-api-with-instagram-login/messaging-api)
- **[UNVERIFIED, third-party]** "Instagram API with Instagram Login doesn't require that setting or a Facebook Page" — [GitHub PR](https://github.com/lapizz-taz/ecom/pull/4)
- Conversations API: `/me/conversations`, `/<CONVERSATION_ID>?fields=messages`, `/<MESSAGE_ID>?fields=id,created_time,from,to,message`. Only the **20 most recent messages** of a conversation can be detailed — [Conversations API](https://developers.facebook.com/docs/instagram-platform/instagram-api-with-instagram-login/conversations-api)

### Inferences
- To keep the admin panel in sync with replies sent from the phone, subscribe to `message_echoes` and store every event, using `app_id` in the echo to tell bot or panel replies from phone or Business Suite replies. Don't rely on the Conversations API for history, because of the 20-message limit.
- Enabling "Allow access to messages" anyway does no harm and avoids surprises.

### Gaps
- No official statement that messages sent from the native Instagram app trigger echo webhooks on the Instagram Login variant. Test this on a real account.

## 9. Handover / multiple apps (Meta Business Suite inbox plus our app)

### Takeaway
On Instagram, the **Handover Protocol is no longer supported (October 23, 2025)**. All businesses were moved to **Conversation Routing**, which is configured in Meta settings: a Default App handles organic DMs and a Marketing App handles ad-originated threads. It is backwards compatible with most handover API calls. The `messaging_handover` and `standby` webhook fields still exist.

### Cited Findings
- "Meta no longer supports the Handover Protocol for Instagram. All businesses have been migrated to Conversation Routing." (Oct 23, 2025). Conversation Routing for Instagram became available on Oct 17, 2023 — [Messenger changelog](https://developers.facebook.com/docs/messenger-platform/changelog)
- The Instagram Moderate Conversations API (block, unblock, move to spam) became available on Oct 21, 2025 — [Messenger changelog](https://developers.facebook.com/docs/messenger-platform/changelog)
- Webhook fields `messaging_handover` and `standby` are listed — [Webhooks](https://developers.facebook.com/docs/instagram-platform/webhooks)
- **[UNVERIFIED, third-party]** Conversation Routing is backwards compatible with most Handover APIs. The Default App handles organic entry points and the Marketing App handles ads — [ManyChat help](https://help.manychat.com/hc/en-us/articles/14281188830748-Conversation-Routing-for-Instagram); [SleekFlow blog](https://sleekflow.io/blog/instagram-messenger-api)

### Inferences
- If only our app and humans in the Instagram app or Business Suite are involved, no routing is needed. Our app receives all webhooks, and human replies come back as echoes. Routing matters only if another automation app (such as ManyChat) is also connected.

### Gaps
- I could not fetch an official Conversation Routing page; the old handover URL returns 404. I did not confirm whether Conversation Routing applies to Instagram Login apps without a Page.

## 10. Current Graph API version and deprecations, 2024–2026

### Takeaway
The latest version is **v26.0 (July 29, 2026)**. The Instagram messaging docs still show **v25.0** in examples. The relevant deprecations are listed below.

### Cited Findings
- Graph API versions:

  | Version | Released | Available until |
  |---|---|---|
  | v26.0 | Jul 29, 2026 | TBD |
  | v25.0 | Feb 18, 2026 | Jul 29, 2028 |
  | v24.0 | Oct 8, 2025 | Feb 18, 2028 |
  | v23.0 | May 29, 2025 | Oct 8, 2027 |
  | v22.0 | Jan 21, 2025 | May 20, 2027 |
  | v21.0 | Oct 2, 2024 | Jan 21, 2027 |

  Source: [Graph API changelog](https://developers.facebook.com/docs/graph-api/changelog)
- The messaging docs use `graph.instagram.com/v25.0/...` — [Messaging API](https://developers.facebook.com/docs/instagram-platform/instagram-api-with-instagram-login/messaging-api)
- Deprecations, 2024–2026:
  - Old Instagram Login scope names (`business_*`) stopped working after Jan 27, 2025 — [Business Login](https://developers.facebook.com/docs/instagram-platform/instagram-api-with-instagram-login/business-login)
  - Handover Protocol on IG ended Oct 23, 2025.
  - `share` attachment deprecated Feb 1, 2026 and removed Apr 27, 2026 (use `ig_post`).
  - `ACCOUNT_UPDATE`, `CONFIRMED_EVENT_UPDATE` and `POST_PURCHASE_UPDATE` tags return error 100 from Apr 27, 2026.
  - Source for the last three: [Messenger changelog](https://developers.facebook.com/docs/messenger-platform/changelog)

### Inferences
- Pin the integration to v25.0 or v26.0. Both are supported into 2028 (v26 until TBD).

### Gaps
- No Instagram messaging-specific changes were found tied to v26.0.
