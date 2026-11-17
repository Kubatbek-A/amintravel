# Meta approval process for an own-account Instagram DM bot (state as of Oct 2026)

Scope: a Kyrgyzstan travel agency builds its own Meta app (VPS backend) that receives and sends Instagram Direct messages for the agency's own Instagram professional account only. An AI bot answers, and managers reply from an admin panel.

Research date: 2026-10-06. Official Meta pages were fetched live on that date. Where WebFetch returned a paraphrase rather than verbatim text, these notes say so. Anecdotal reports are labelled **[ANECDOTAL]**.

## 1. App modes (Development / Live) and access levels (Standard / Advanced): is App Review needed for an own-account bot?

### Takeaway
Meta's current Instagram Platform docs say **Standard Access is the intended level for an app that serves only Instagram professional accounts you own or manage**. Advanced Access, which needs App Review and Business Verification, is described as needed only for serving accounts you don't own or manage. However, Meta's Instagram **webhooks page requires the app to be in Live mode** before any webhook notifications are sent. A recurring community report (2025) says DM webhooks from customers who have no role on the app only arrived after App Review and Live mode. The official "own account = Standard Access" rule therefore conflicts with practical reports. The safe plan is to build for Standard Access but expect to need App Review for `instagram_business_manage_messages`. Treat "no review needed" as unconfirmed until it has been tested with a real non-role customer account.

### Cited Findings
- Official, Instagram Platform overview: "Standard Access is the default access level for all apps and limits the data your app can get. It is intended for apps that will only be used by people who have roles on them, during app development, or for testing your app." The page also says this level suits apps serving only your own professional account or accounts you manage (paraphrased by the fetch tool). — [Instagram Platform Overview](https://developers.facebook.com/docs/instagram-platform/overview)
- Official: "Advanced Access is the access level required if your app serves Instagram professional accounts that you don't own or manage and can be used by app users who do not have a role on your app or a role on a business portfolio that has claimed your app." It requires App Review and Business Verification. — [Instagram Platform Overview](https://developers.facebook.com/docs/instagram-platform/overview)
- Official, Messaging API page (Instagram API with Instagram Login), requirements: "Advanced Access if your app serves Instagram professional accounts you don't own or manage"; "Standard Access if your app serves Instagram professional accounts you own or manage". The permissions needed are `instagram_business_basic` and `instagram_business_manage_messages`. Testers must have roles on both the app and the Instagram professional account. — [Instagram Messaging API](https://developers.facebook.com/docs/instagram-platform/instagram-api-with-instagram-login/messaging-api)
- Official, Webhooks page: "Apps must be set to **Live** in the App Dashboard to receive webhook notifications." The page also says "Advanced Access is required to receive `comments` and `live_comments` webhook notifications."
  - On one fetch, the tool's summary also said Advanced Access for `instagram_business_manage_messages` is needed for message webhooks.
  - A second fetch asking for verbatim text quoted Advanced Access only for comments and live_comments.
  - **Unresolved:** whether the webhooks page explicitly requires Advanced Access for `messages`. — [Instagram Webhooks](https://developers.facebook.com/docs/instagram-platform/webhooks)
- Official, Webhooks page: you must also call `POST /me/subscribed_apps` with `subscribed_fields` (for example `messages`). Configuring webhooks in the dashboard alone is not enough. — [Instagram Webhooks](https://developers.facebook.com/docs/instagram-platform/webhooks)
- Official, Graph API access levels (Russian-language version): Standard Access permissions can be requested only from users who have a role in the app, while Advanced Access permissions can be requested from any app user. Business apps receive Standard Access automatically. Advanced Access requires Business Verification, and App Review may be required. — [Access levels](https://developers.facebook.com/docs/graph-api/overview/access-levels)
- Official, Business Verification: "If your app will only be used by app users who have a role on the app itself you do not need to complete verification; these users can grant your app any permissions at any time and all features are always active." — [Business Verification](https://developers.facebook.com/docs/development/release/business-verification/)
- Official, older Messenger-Platform Instagram flow (Facebook Login variant): the final step is "Complete the App Review process and request approval for all permissions". Prerequisites are a professional account, a connected Facebook Page, and the permissions `instagram_basic`, `instagram_manage_messages` and `pages_manage_metadata`. — [Messenger Platform Instagram get started](https://developers.facebook.com/docs/messenger-platform/instagram/get-started)
- **[ANECDOTAL, Aug 2025]** n8n community thread: Instagram DM webhooks fired only for tester accounts.
  - Reply: "In development mode, only accounts added as 'testers' can trigger webhooks… Once you've completed the App Review process, your app should work for all users."
  - The original poster's final fix was subscribing the webhook to the messages field after approval.
  - [n8n community](https://community.n8n.io/t/instagram-dms-webhooks-work-only-in-test-mode/176851)
- **[ANECDOTAL, 2026 blog]** "Accounts with a role on the app (admin, developer, tester) work under Standard Access. Anyone else needs Advanced Access, which needs App Review." — [postmcpai.com 2026](https://www.postmcpai.com/instagram-messaging-api)

### Inferences
- In Meta's model, the "app user" is the person who logs in and grants permissions, which here is the agency's own Instagram account. The customers who send DMs are not app users. Read literally, the official docs say an own-account app with Standard Access plus Live mode should work.
- Community reports say message webhooks from non-role senders don't arrive without Advanced Access. Their wording is vague and may mix up "app user" with "message sender", so the evidence is mixed.
- Practical path:
  1. Give the agency's Instagram account owner a role on the app (Instagram Tester or Admin).
  2. Switch the app to Live. This needs a privacy policy URL and the other basic settings.
  3. Test with a stranger's Instagram account.
  4. If DMs from that account don't arrive, submit App Review for `instagram_business_manage_messages`. That submission also triggers Business Verification.
- Switching the app to Live is required in any case for webhooks.

### Gaps
- No verbatim official sentence says either "own-account apps with Standard Access receive DMs from any customer" or "they don't". No first-hand 2026 test report specific to the Instagram Login API settles this.
- The webhooks page wording on Advanced Access for `messages` could not be confirmed verbatim.

## 2. App Review for `instagram_business_manage_messages` / `instagram_manage_messages`

### Takeaway
App Review requires the following before submission:
- complete app settings: privacy policy URL, 1024x1024 icon, category, and a data deletion URL or callback
- acceptance of the Platform terms
- a use-case description for each permission
- a screencast for each permission showing the login flow and the feature in use: English UI, at least 1080p, no audio
- reviewer access instructions, without personal credentials

Meta says to expect a decision within about one week. Anecdotally, a first rejection is common.

### Cited Findings
- Official submission guide, app settings: a privacy policy URL; an app icon of 1024x1024 with no Meta trademarks; an accurate category; a data deletion URL or callback under "Complete App Settings"; and acceptance of the Platform terms before submission. — [App Review submission guide](https://developers.facebook.com/docs/resp-plat-initiatives/individual-processes/app-review/submission-guide)
- Official screencast rules:
  - "Use English as the app UI language"
  - resolution of at least 1080p, with the monitor capped at 1440px width
  - "Increase your mouse's cursor size"
  - add captions where the content isn't self-explanatory
  - no audio
  - [submission guide](https://developers.facebook.com/docs/resp-plat-initiatives/individual-processes/app-review/submission-guide)
- Official, reviewer access: give detailed access instructions; "Do not include your personal Meta Technologies app account's credentials." — [submission guide](https://developers.facebook.com/docs/resp-plat-initiatives/individual-processes/app-review/submission-guide)
- Official timing: a decision is expected within one week of submission. — [submission guide](https://developers.facebook.com/docs/resp-plat-initiatives/individual-processes/app-review/submission-guide)
- Official: "Apps in Live mode can only request approved permissions from app users." Business Verification is required before or during submission, depending on the business's status. — [submission guide](https://developers.facebook.com/docs/resp-plat-initiatives/individual-processes/app-review/submission-guide)
- Official, Permissions reference: "Selecting unneeded permissions is a common reason for rejection during app review." Each permission needs a use-case description and a screencast showing the full login flow and how the data is used in the app. — [Permissions reference](https://developers.facebook.com/docs/permissions/reference/instagram_business_manage_messages)
- **[ANECDOTAL, 2026]** Rejection reasons and timing from third-party guides:
  - Most rejections come from incomplete screencasts, or each permission not being shown separately.
  - The messaging permission needs a working webhook: "no callback URL means rejection".
  - DM access is rejected if the use case isn't clearly business-to-customer support.
  - Approval takes from a few days to several weeks, and agencies report up to 3 rejections.
  - [woopsocial 2026](https://woopsocial.com/blog/meta-app-review-rejected-2026-fix-guide), [Blotato 2026](https://www.blotato.com/blog/instagram-api-pricing), [saurabhdhar](https://www.saurabhdhar.com/blog/why-meta-app-review-gets-rejection-how-to-get-approved) (these were search snippets; the full pages were not read)
- **[ANECDOTAL, vendor]** "the timeline for receiving a response from Meta typically ranges from 24 to 48 hours… for complex apps… up to a week." — [singhamandeep.com](https://singhamandeep.com/instagram-messaging-api-approval-getting-instagram_business_manage_messages-2026/)

### Inferences
- A screencast for this use case should show the following, in order:
  1. Instagram Login with the permission grant.
  2. A customer sending a DM.
  3. The message appearing in the admin panel through the webhook.
  4. A manager or the bot replying.
  5. The reply arriving in Instagram.
- Request only `instagram_business_basic` and `instagram_business_manage_messages`.
- Plan for 1 to 3 weeks, including one resubmission.

### Gaps
- No official list of rejection reasons specific to `instagram_business_manage_messages`. The permission reference page's text for this permission was not extracted in full.

## 3. Business Verification

### Takeaway
Business Verification is required only when the app needs Advanced Access or will be used by people with no role on the app or its business portfolio. The documents must prove the legal name, and the address or phone number. The legal name must match Business Settings exactly. Documents in **Russian are accepted**. I found no official statement that excludes Kyrgyzstan, but also no Kyrgyzstan-specific document list or success report.

### Cited Findings
- Official: "As of February 1, 2023, if your app requires advanced level access to permissions, you might need to complete Business Verification." Verification is not needed if only role users use the app. The process has two steps: connect the app to a business portfolio in the App Dashboard, then verify that business in Business Manager. — [Business Verification](https://developers.facebook.com/docs/development/release/business-verification/)
- Official: "You must complete Business Verification if your app requires Advanced Access; if your app will be used by app users who do not have a Role on the app itself, or a Role in a Business that has claimed the app." — [Instagram Platform Overview](https://developers.facebook.com/docs/instagram-platform/overview)
- Accepted document types, per third-party summaries of Meta's help center:
  - certificate or articles of incorporation
  - business registration or licence
  - government business tax document
  - business bank statement
  - utility bill (proves address and phone only)
  - Name, address, phone, email and website must match the documents. The legal name must match Business Settings exactly.
  - [respond.io](https://respond.io/help/whatsapp/meta-business-verification), [wati](https://support.wati.io/en/articles/11463209-why-can-t-my-business-be-verified-by-meta), [ArabyBot 2026](https://arabybot.com/guides/meta-business-verification?lang=en) (search snippets)
- Supported document languages include **Russian**, along with Arabic, English, French, German, Turkish and others. — [360dialog](https://docs.360dialog.com/docs/resources/meta-business-verification)
- Common rejections:
  - name mismatch
  - cropped or illegible scans
  - address or registration number discrepancies
  - "legal business name not being present or visible on the business website"
  - [360dialog](https://docs.360dialog.com/docs/resources/meta-business-verification)
- The country-specific document list on Wati covers about 15 countries. None of Kyrgyzstan, Kazakhstan, Russia or Uzbekistan is listed. Other countries fall back to the generic document types. — [wati by country](https://support.wati.io/en/articles/11463208-meta-business-verification-required-documents-by-country), [360dialog "Other countries"](https://docs.360dialog.com/docs/resources/meta-business-verification)
- The official help center article "Verify your business in Meta Business Suite" exists, but its body did not load through WebFetch. — [Meta Business Help Center](https://www.facebook.com/business/help/2058515294227817)

### Inferences
- If the own-account Standard Access path works, Business Verification is not needed at all.
- If App Review is needed, Business Verification will be triggered too. For a Kyrgyz ОсОО, a likely document set is:
  - the Ministry of Justice registration certificate (свидетельство о государственной регистрации), in Russian, as proof of legal name
  - a bank statement or utility bill for address and phone
  - a website on the company's own domain showing the exact legal name, address and phone
- An ИП (sole proprietor) is likely harder to verify, because its legal name is a person's name.

### Gaps
- No official or anecdotal report found of a Kyrgyzstan ИП or ОсОО passing or failing Meta Business Verification.
- No official timelines found. Domain verification as a formal requirement is unconfirmed; it appears only as anecdotal "website must show legal name".

## 4. Tech Provider vs direct business app

### Takeaway
The agency is a **direct developer / own-business app**, not a Tech Provider. The Tech Provider route applies only when an app serves other businesses' accounts.

### Cited Findings
- Apps claimed by a business can't be used by other businesses until that business is verified as a Tech Provider, or unless the person using the app has a role on the app. Meta's check runs in this order:
  1. The endpoint checks whether the person who granted the permission has a role on the app.
  2. If not, it checks whether the claiming business is a verified Tech Provider.
  - "If you are using the API for yourself as a Direct Developer, you do not need Advanced access or app review."
  - This text comes from a search summary drawn largely from WhatsApp-oriented Meta docs. It was not confirmed verbatim on the Instagram docs.
  - [Meta Solution Partner overview](https://developers.facebook.com/documentation/business-messaging/whatsapp/solution-providers/overview), [Business Verification](https://developers.facebook.com/docs/development/release/business-verification/)

### Inferences
- Do not apply to be a Tech Provider.

### Gaps
- The verbatim "Direct Developer" sentence could not be pinned to a specific Instagram doc.

## 5. Required app settings and Data Use Checkup

### Takeaway
Before going Live or submitting for review, the app needs:
- a privacy policy URL
- a data deletion instructions URL or callback
- a 1024x1024 icon
- a category
- a link to a business portfolio, if Business Verification applies
- acceptance of the Platform terms

The Data Use Checkup is part of the flow once Business Verification is approved.

### Cited Findings
- The settings listed above. — [submission guide](https://developers.facebook.com/docs/resp-plat-initiatives/individual-processes/app-review/submission-guide)
- "If business verification is approved, you'll answer data handling questions" (the Data Use Checkup). — [submission guide](https://developers.facebook.com/docs/resp-plat-initiatives/individual-processes/app-review/submission-guide)
- Permissions unused for 90 or more days require users to re-authorize. — [Permissions reference](https://developers.facebook.com/docs/permissions/reference/instagram_business_manage_messages)

### Gaps
- Not verified this session: whether the Data Use Checkup is annual, and whether Terms of Service are mandatory. Meta has historically required an annual Data Use Checkup for apps with Advanced Access, but that is from model knowledge and needs confirming.

## 6. Instagram account requirements

### Takeaway
The account must be an Instagram **professional account (Business or Creator)**. With the newer "Instagram API with Instagram Login", a Facebook Page link isn't needed; the older Facebook Login / Messenger-Platform flow requires one. "Allow access to messages" must be turned on in the Instagram app.

### Cited Findings
- "To use the APIs, your app users must have an Instagram professional account. An Instagram professional account can be for a business or creator." With Facebook Login for Business, the user must also be able to perform admin-equivalent tasks on the linked Facebook Page. — [Instagram Platform Overview](https://developers.facebook.com/docs/instagram-platform/overview)
- The Facebook Login flow requires "A Facebook Page connected to that account" and MODERATE task rights on that Page. — [Messenger Platform Instagram get started](https://developers.facebook.com/docs/messenger-platform/instagram/get-started)
- "Instagram Settings > Messages and story replies > Message controls > Connected Tools > toggle Allow Access to Messages". — [Messenger Platform Instagram get started](https://developers.facebook.com/docs/messenger-platform/instagram/get-started)
- **[ANECDOTAL, 2026]** If this toggle is off, "webhooks never arrive and there is no error". — [postmcpai.com](https://www.postmcpai.com/instagram-messaging-api)
- 24-hour rule: replies must be sent within 24 hours of the customer's message. The human agent tag allows later replies by human agents. — [Instagram Messaging API](https://developers.facebook.com/docs/instagram-platform/instagram-api-with-instagram-login/messaging-api)

### Gaps
- No official requirement for two-factor authentication on the Instagram account was found. Meta's 2FA requirements for Business Manager admins were not verified.

## 7. Country restrictions and sanctions (Kyrgyzstan)

### Takeaway
No official Meta source was found that restricts Meta developer accounts or Business Verification for Kyrgyzstan. Russian-language documents are accepted.

### Cited Findings
- Russian is among the supported languages for verification documents. — [360dialog](https://docs.360dialog.com/docs/resources/meta-business-verification)
- The EU has considered anti-circumvention measures involving Kyrgyzstan under its Russia sanctions regime. This is EU policy, not a Meta rule. — [globalsanctions.com](https://globalsanctions.com/region/kyrgyzstan/)

### Inferences
- Kyrgyzstan is not a comprehensively sanctioned country, so a block on the developer account is unlikely.
- Risk factors include payment or bank details linked to sanctioned Russian banks, and VPN or IP mismatches that trigger account integrity checks. These are unverified.

### Gaps
- No Meta list of countries where Business Verification is unsupported was found. No first-hand Kyrgyz reports were found.
