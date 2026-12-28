---
sidebar_position: 9
title: Support desk
---

Open **Admin Dashboard** from your profile menu, then select **Support desk** in the admin sidebar. On a phone, open the navigation menu first to see the sidebar. Use **Inbox**, **Reports**, and **Settings** at the top of the desk to switch views.

Select **Users**, **Organizations**, or **Waitlist** in the sidebar to open another admin screen. Select **Back to app** above your profile to return to the app.

The Support desk is available to platform administrators. Organisation administration does not grant platform support access. The desk covers private requests from all Users, including Users without an active organisation.

When guest intake is enabled, the desk also includes private requests from external
products. Use **Product** to filter by the configured product context. Each guest
conversation shows its product and **Unverified guest contact** details. Email and
external identity details are context only: they do not prove account ownership or
link conversations from different devices. Replies, private notes, assignment,
translation and human takeover work in the same desk. A new proactive conversation
still selects a signed-in User; guests start their own conversations.

## Find and answer a request

The **Inbox** opens on unresolved, active conversations across the platform. Select a row to see the conversation beside the list. On a narrow screen the conversation fills the inbox. Use **Back to conversations** to return to the list.

- Select **Open**, **Resolved**, or **All**. **All** includes snoozed conversations. Search by customer name, subject, or public message. Under **Filters**, choose a priority, who owes the next reply, or an assignee. Choices take effect immediately.
- In **Reply**, write a message and select **Send** or press **Enter**. Use **Shift + Enter** for a new line. Attach files with the paperclip, drag and drop, or paste. Use **Private note** for staff-only messages and attachments. You can switch between Reply and Private note while composing. Each keeps its own text and files.
- For proactive contact, choose **New conversation**, find the recipient by name or email, and send the first message. The conversation starts with human handling.
- Select **Resolve** in the header when the work is finished. **Reopen** or a new customer reply returns the conversation to Open.

## Manage work

Open **Conversation details** beside **Resolve**. Use **Take Case** to assign the thread to yourself, or **Change assignment** to choose another administrator or unassign it. Select a priority and who owes the next reply. Toggle shared tags to add or remove them. Choose a local date and time to snooze the thread, or save an empty date to clear a snooze. A customer reply wakes it immediately.

Open **Settings** to create shared tags and saved replies. Select a saved reply in the composer to insert it into your draft before sending. Open **Reports** to see queue counts, response statistics, feedback, and the oldest unanswered conversations.

If another admin changed the request, refresh before saving again. A stale edit returns a conflict rather than overwriting their work.

Each message shows a **Source** label in the desk, such as `web` or `react-native`. The sending client chooses it; `unknown` means no label was supplied. It helps identify the client used for that message and does not verify the device or author. A Case can contain messages from several clients.

Messages and internal notes display Markdown, including **bold text**, lists, code and links. Write `[guide title](https://example.com/guide)` to share a public help page. The same formatting appears in **Show original** and viewing translations. Links open in a new tab. HTML is displayed as text; use attachments for images.

## Translation, AI and hours

In **Settings**, enter 1–365 whole days under **Days of inactivity before resolution** and select **Save**. The default is 7 days. The setting applies to existing open requests. A message or a case update restarts the timer. Reading a conversation leaves the timer running. Snoozed requests stay open until they wake. A customer can reopen a resolved request by replying.

Open **Settings** to choose natively supported locales, the fallback admin locale, feedback and the reply expectation. If settings or documentation cannot load, an error appears. Choose **Retry** to reload the failed information. Admin locale choices must be application locales. **My working locale** controls additional viewing translations. Open **Message options** and choose **Translate to my working language** when needed.

AI and translation have separate enable switches. Their providers must first be configured by the app operator. Enable the feature, then enter every usage limit before selecting **Save**: monthly and per-User calls, maximum input and output text sizes, concurrency, attempts (1–3) and timeout (100–60,000 ms). All limits must be whole numbers within the allowed range. Empty or invalid limits block saving; correct the highlighted field and save again. Disabled features do not require limits. After a successful save, Settings refreshes with the saved values and you can continue editing on the same screen. Previously saved values remain visible when you reopen Settings. Exceeding an allowance preserves human messaging.

**AI handoff messages** lets you write the message sent when AI cannot answer and passes the request to a person. Enter up to 2,000 characters in each app locale’s field, including regional locales, then select **Save** for general settings. Say that the assistant cannot help and that a team member will contact the customer in this conversation. The customer’s support language selects the message. An empty field uses the base-language message, then the fallback admin locale’s message, then a built-in message (Polish for Polish, English otherwise). These messages appear once in the conversation as **Support update** messages; the request stays open and waiting on support. They do not count as an answer in Reports or invite the customer to reply OK. Choosing **Talk to a person** or a staff takeover stops AI without sending this failure message. Previously sent messages keep their original wording when you edit a template.

When translation is enabled, select **Preview translation** in **Reply** before choosing **Send** to hold a public reply for review. Without this selection, a successful translation publishes automatically. The checkbox is hidden when translation is off.

For a reply already held for review, check the text and choose **Publish preview** to send it. If translation was skipped because it was off or the languages matched, the preview shows the original text. A held or failed reply offers **Retry**, **Send original** and **Publish preview**. If the support language changes while a reply is held, it automatically prepares the reply in the new language. Any earlier preview is cleared; review the new preview before choosing **Publish preview**. When the new language matches the authored message, the original text is used and preview approval is still required if selected. A failed translation never silently sends untranslated text. Unfinished replies are not delivered after their author loses permission to reply; another authorised agent can send a new reply. **Show original** reveals the authored text.

**Talk to a person**, **Take Case**, or a public staff reply stops unfinished AI answers. Human control persists across reopening. **Re-enable AI for this Case** is an explicit admin action. AI uses approved public documentation, provides source links, and hands off when evidence or automation is unavailable.

The documentation section shows release status. Upload the release manifest supplied by the app operator to refresh help content, or **Withdraw** a release to stop using it. A failed refresh keeps the previous authorised compatible release. If processing failed, ask the app operator to correct the cause, then upload the same manifest again to retry. Previously processed content is reused. Background refresh does not keep retrying failed processing. Human support continues without a valid AI corpus.

Configure human hours with a time zone, weekday windows and holiday dates. Hours communicate availability; they do not enforce a response-time promise or pause the calendar-time metrics. Enabled AI may answer outside those hours.

## Metrics and feedback

Response statistics use Cases created since the selected date. The overview shows the median, p95, sample count and unanswered count; a partial sample is explicitly labelled. First human response includes time spent with AI. Handoff wait starts when human help is requested. Pending translations and notes do not satisfy reply clocks, and consecutive User messages do not reset an outstanding request. A delayed translation does not answer questions sent after that reply was submitted. Those newer questions stay in the oldest unanswered list until a later reply is delivered.

Feedback is an optional one-click unhappy/neutral/happy rating after a genuine resolved exchange. Happy ratings divided by all responses form positive CSAT, with human and AI exchanges shown separately. Ratings never change the request's lifecycle. Reports describe retained data; Purged history is removed from them.

## Redaction and account lifecycle

For sensitive content, open **Message options**, enter a **Redaction reason (audit)** and choose **Redact**. Original text, translations and attachment access are removed; a tombstone remains. Unfinished AI answers that used the removed text are cancelled and the request is handed to a person. Storage cleanup may remain pending while recent upload authorisations expire. A Purge may ask you to retry after five minutes rather than report unfinished cleanup as complete.

Closing a User blocks their Support access and autonomous replies while staff retain grace-period access. Restoring a User does not resume old automation. Purging a requester removes their requests and Files. Purging a staff account removes its identity links, private audit reasons, private notes and unsent replies; published replies and their Files remain in the customer’s retained requests. Use Redact to remove sensitive content from those requests. App-configured retention may remove resolved requests. A new customer reply keeps an active request out of retention cleanup. There is no default resolved-request expiry.

Save general settings and support hours separately. Saving one section keeps unsaved edits in the other section on screen; those edits are saved only when you select that section’s **Save**. While a save is in progress, wait for it to finish before saving again. If a save fails, your entries remain available to correct and retry. **My working locale** remains your personal preference.

If another admin has saved newer settings, your save is rejected and your entries remain on screen. Select **Load current settings** and review **Current saved settings**. Editing is paused until you choose whether to keep or discard your edits. Select **Keep my edits** to retain the fields you changed and load current saved values for the other fields, then save the section you intend to update. Select **Discard my edits** to replace all unsaved entries with the current saved settings. Nothing is retried or saved automatically. If loading fails, your entries remain; try **Load current settings** again. Another admin saving again can cause another conflict.

## FAQ

### Why does an attachment-only reply fail when preview is selected?

A publication preview needs message text. Add a caption before using **Preview
translation**, or turn preview off and choose **Send** to send files without text.
A rejected preview does not publish its attachments. If the error remains,
ask your app operator to check the visible message.

### Why is the Support recipient unavailable?

Guest access may have expired or been revoked, or the operator may have disabled
that product. New public replies and automation stop for that Guest; existing
records and authorised internal notes remain available under the retention
policy. Further customer help needs a new private history and request. Email does
not recover the old access. For User-owned requests, check whether the requester
account is closed or banned. If the cause is unclear, ask your app operator.
