# VAL-01 Google OAuth and Gmail contracts

[GitHub issue #1](https://github.com/benmaxlevy/JobberIO/issues/1)

## Evidence

Google’s public Gmail discovery document (revision `20261116`) and OpenID discovery document were fetched and checked against the endpoints, scopes, query parameters, and JSON fields below. The three Figma screens were reviewed for expected behavior. Live observations from the JobberIO OAuth Web client and controlled Gmail sample are recorded below. [Gmail discovery](https://gmail.googleapis.com/$discovery/rest?version=v1) · [OpenID discovery](https://accounts.google.com/.well-known/openid-configuration)

A local run against synthetic responses exercised the loopback callback, invalid state rejection, OAuth exchange and refresh, rejection of a verified wrong account, historical and history pagination, late labeling, invalid checkpoint handling, message and thread header comparisons, and the positive and negative Sent lookups.

| Workflow | Product expectation |
| --- | --- |
| [Connect Google](https://www.figma.com/design/xjnGqbncMfcOiOAqbwnidi/JobberIO?node-id=10-16251) | One authorized identity, separate read and send permissions, and explicit approval before each send. |
| [Google / Gmail settings](https://www.figma.com/design/xjnGqbncMfcOiOAqbwnidi/JobberIO?node-id=10-14795) | Report granted capabilities and connection state. Import from the selected Gmail label, with `Apps` as the product default. |
| [Gmail Sent reconciliation](https://www.figma.com/design/xjnGqbncMfcOiOAqbwnidi/JobberIO?node-id=10-7649) | Show confirmed delivery only when the Sent message matches the approved message. |

## OAuth and account policy

- Request `openid email` for identity, `https://www.googleapis.com/auth/gmail.readonly` for application and correspondence reads, and `https://www.googleapis.com/auth/gmail.send` for approved delivery. Google classifies read access as restricted and send as sensitive. The read grant covers the mailbox. JobberIO enforces the configured label for application ingestion and known-thread limits for correspondence. The metadata scope alone cannot read message bodies or use the `q` parameter. [Gmail scopes](https://developers.google.com/workspace/gmail/api/auth/scopes) · [Message listing](https://developers.google.com/workspace/gmail/api/reference/rest/v1/users.messages/list)
- Use a Web application OAuth client and the server-side authorization code flow. Register the exact callback URI, including scheme, host, port, and path. Use `http://localhost:8765/oauth/google/callback` for this local probe and register the actual HTTPS backend callback when deploying. Send `response_type=code`, `access_type=offline`, a one-time session-bound `state`, an OIDC nonce, and a PKCE S256 challenge. Exchange the code at the token endpoint with the same redirect URI and the PKCE verifier. [Web server authorization](https://developers.google.com/identity/protocols/oauth2/web-server) · [OpenID Connect](https://developers.google.com/identity/openid-connect/openid-connect)
- Validate the ID token signature, issuer, audience, expiry, and nonce. On first connection require the configured exact verified email before persisting any credential or creating a session. Bind future authorizations to the validated Google `sub`, which is stable even when email changes. The consent screen's test-user list or Workspace admin restrictions govern access to the Google client. JobberIO still needs its own allowlist. Check granted scopes and expose missing capabilities. [OpenID Connect](https://developers.google.com/identity/openid-connect/openid-connect) · [OAuth policies](https://developers.google.com/identity/protocols/oauth2/policies)
- The code exchange can include a refresh token. A repeat authorization can omit it. Preserve the last valid encrypted refresh token for the same identity and client if the response omits a replacement. Use `prompt=consent` for a deliberate reconnect when a fresh grant is needed. Refresh with `grant_type=refresh_token`. Surface reconnect when Google rejects the credential as invalid or revoked. Google documents a seven-day refresh-token lifetime for External apps in Testing when Gmail scopes are requested. That configuration is for the spike. Confirm the account's consent and publishing policy before relying on unattended sync. [Web server authorization](https://developers.google.com/identity/protocols/oauth2/web-server) · [Refresh-token expiration](https://developers.google.com/identity/protocols/oauth2#expiration)

## Gmail REST contract

Requests use the Gmail API base URL `https://gmail.googleapis.com/gmail/v1/users/me` with bearer authorization. Names and values below describe the wire contract. Example identifiers and header values are synthetic.

| Operation | Request | Response or interpretation |
| --- | --- | --- |
| Resolve label | `GET /labels` | Select the configured display name from `labels[].name` and use its `id`. Pause import if missing. [Labels list](https://developers.google.com/workspace/gmail/api/reference/rest/v1/users.labels/list) |
| Capture baseline | `GET /profile?fields=historyId` | Store `historyId` as a string before the bounded historical scan. [Gmail profile](https://developers.google.com/workspace/gmail/api/reference/rest/v1/users/getProfile) |
| List historical messages | `GET /messages` with `labelIds=LABEL_TEST`, a date-bounded `q`, `maxResults`, and then `pageToken` | Entries carry Gmail `id` and `threadId`. Continue until `nextPageToken` is absent, including a short or empty page. `resultSizeEstimate` is an estimate. Use epoch seconds in `after:` or `before:` for explicit time bounds. The default listing excludes Spam and Trash even when the message carries the requested label. [Message listing](https://developers.google.com/workspace/gmail/api/reference/rest/v1/users.messages/list) · [Date filtering](https://developers.google.com/workspace/gmail/api/guides/filtering) |
| Read incremental history | `GET /history` with `labelId=LABEL_TEST`, `startHistoryId`, and then `pageToken` | Inspect typed arrays `messagesAdded`, `messagesDeleted`, `labelsAdded`, and `labelsRemoved`. A `labelsAdded` entry carries `message.id` and the added `labelIds`. Google documents HTTP 404 for an expired checkpoint. Verify late-label visibility under the label filter before relying on it. [History list](https://developers.google.com/workspace/gmail/api/reference/rest/v1/users.history/list) |
| Confirm membership and headers | `GET /messages/MSG_TEST?format=metadata` with repeated `metadataHeaders` | Use current `labelIds[]`; for application ingestion, only request the body after current membership is confirmed, and discard it if the returned membership changed. Metadata can contain `payload.headers[]` with `Message-ID`, `In-Reply-To`, `References`, `From`, `To`, and `Subject`. Header names are case-insensitive and some headers can be absent. [Message get](https://developers.google.com/workspace/gmail/api/reference/rest/v1/users.messages/get) · [Message resource](https://developers.google.com/workspace/gmail/api/reference/rest/v1/users.messages) |
| Inspect a known thread | `GET /threads/THREAD_TEST?format=metadata` with repeated `metadataHeaders` | Expect `id` and `messages[]` with message IDs and headers. Compare each message separately since label membership can differ across thread messages. Keep Gmail resource IDs distinct from RFC Message-IDs. [Thread get](https://developers.google.com/workspace/gmail/api/reference/rest/v1/users.threads/get) · [Gmail search behavior](https://developers.google.com/workspace/gmail/api/guides/filtering) |
| Send approved MIME | `POST /messages/send` with `{"raw":"<base64url encoded RFC 2822 MIME>"}` | Successful calls return a Gmail Message resource. Record its `id` and `threadId` with the preallocated RFC Message-ID. For replies to a known thread, Gmail expects `threadId`, appropriate `References` and `In-Reply-To`, and a matching Subject. [Send guide](https://developers.google.com/workspace/gmail/api/guides/sending) · [Threading rules](https://developers.google.com/workspace/gmail/api/guides/threads) |
| Find in Sent | `GET /messages` with `labelIds=SENT`, `q=rfc822msgid:val-01-example@example.invalid`, and `includeSpamTrash=true` | A Sent message can retain the `SENT` label in Trash. Look up candidates by Gmail ID, confirm Sent label and exact RFC Message-ID, and compare the recipient and content with the approved snapshot. Missing, multiple, or inconsistent results remain unresolved. Google documents bracketed and bare search examples. The provider does not document an indexing deadline or preservation of a client-supplied ID across send and Sent lookup. [Message listing](https://developers.google.com/workspace/gmail/api/reference/rest/v1/users.messages/list) · [Gmail search operators](https://support.google.com/mail/answer/7190) |

For JobberIO, persist the terminal history checkpoint only after every page and its eligible downstream work are durable. Treat history IDs and cursor tokens as opaque. On HTTP 404, preserve the previous checkpoint until bounded reconciliation and catch-up finish. Surface the date range and possible coverage gap because Google’s general recovery guidance calls for a full sync. Deduplicate by Gmail message ID and keep ambiguous send outcomes unresolved until positive evidence supports a result. [Gmail synchronization](https://developers.google.com/workspace/gmail/api/guides/sync) · [JobberIO architecture](../architecture.md#5-gmail-synchronization-contract)

## Controlled live run

### Setup

1. Enable Gmail API in a Google Cloud project. Under Google Auth Platform → Audience, use External with publishing status Testing. Under Test users, select Add users and save the controlled Gmail address. Configure the two Gmail scopes in Data Access. [Google Auth Platform setup](https://support.google.com/cloud/answer/15544987) · [Audience settings](https://support.google.com/cloud/answer/15549945)
2. Create a Web application OAuth client. Register `http://localhost:8765/oauth/google/callback` under Authorized redirect URIs. Keep its downloaded JSON outside the repository with owner-only permissions. Run the browser and probe on the same computer.
3. For mailbox checks, use a dedicated Gmail test mailbox and a label named `JobberIO-VAL-01-<run>`. Label a recent synthetic original and reply in the same two-message thread. Leave a third recent synthetic message in a separate thread unlabeled. Use only these synthetic messages for the read sample.

### Read and authorization checks

Run the dependency-free probe in a private terminal with Node.js 22 or later.

```sh
node scripts/val-01-gmail.mjs /private/path/to/client.json --consent
```

1. Enter the test mailbox address and open the displayed Google consent URL. Confirm both Gmail permissions, refresh-token receipt, and refresh success. A separate run without `--consent` captures repeat-grant behavior. To verify state rejection, first visit the local callback with a deliberately different state and no real authorization code. Expect HTTP 400, then use the real consent URL.
2. For the allowlist failure case, run again with a different expected mailbox address and authorize the same controlled Google account. Expect the app to reject the verified identity before any Gmail calls. To test Google’s own audience restriction independently, only use a second account you control that is absent from the test-user list.
3. Select the label checks. The probe captures a baseline and lists two labeled messages with a page size of one. At the prompt, apply the test label to the third message in Gmail. Expect a third list result and a corresponding `labelsAdded` entry after the baseline under the same label ID. Record the number of history pages and whether Gmail supplied a terminal checkpoint. By default the probe uses the regular application listing. To reproduce the diagnostic with the isolated third message in Trash, add `--include-trash`.
4. The probe uses `startHistoryId=1` as an invalid checkpoint candidate and expects 404. It also checks the late message's current membership and compares the original and reply headers from the known synthetic thread. If filtered history misses the late-label change, reproduce with a new controlled sample and compare the same window with and without `labelId` in the dedicated mailbox. Keep the production checkpoint strategy provisional until the discrepancy is understood.
5. The Sent lookup is optional. Enter the preallocated, bracketed RFC Message-ID from the approved test below. The probe searches Sent, including Trash, and checks exact header matches alongside a generated negative control. If Gmail returned a different stored ID, check it in a separate read-only run. Record time to first match when observable. A missing match is insufficient evidence to repeat transport.

The probe requests both Gmail grants and calls only Gmail GET endpoints. It reads metadata on the controlled sample and emits counts, status codes, and match flags. Copy only those observations into the report. Keep authorization URLs, tokens, raw responses, and mailbox identifiers private.

### Controlled send

| Field | Approved test value |
| --- | --- |
| From and To | Same user-controlled test mailbox. The exact address was approved privately. |
| Subject | `JobberIO VAL-01 controlled Gmail delivery test` |
| Body | `This is a controlled JobberIO Gmail API delivery test.` |
| Attachments | None |
| CC and BCC | None |
| RFC Message-ID | Generate a unique value for this run and record it privately before delivery. |

For a new run, obtain exact-message approval before submitting one MIME message manually through `messages.send`. Record the HTTP status, preservation of the RFC ID, first-match timing, content and recipient match, and negative-control result. If transport is ambiguous, reconcile using the same ID and leave the test unresolved if evidence stays inconclusive. Automated checks use simulated responses.

### Observed results

| Live check | Observation |
| --- | --- |
| Callback and consent | The exact loopback redirect worked. A mismatched state returned HTTP 400 before code exchange. The verified expected identity passed. The code exchange granted both Gmail scopes. |
| Refresh and repeat authorization | Forced consent returned a refresh token. Refresh returned an access token without a replacement refresh token. Later authorization without forced consent returned an access token and omitted the refresh token. |
| Wrong account | The same live signed, verified Google identity was rejected when it did not match the probe's configured allowlist. Google's separate denial for a non-test user remains untested. |
| Historical pagination | Two labeled messages in one thread returned across three pages with `maxResults=1` and a date bound. The third sample's metadata included the test label after it was applied. The third was in Trash and absent from both the default date-bounded and undated lists. An explicit Trash-inclusive list returned all three messages across four pages. |
| Late labeling and invalid checkpoint | Filtered history returned the third message's exact `labelsAdded` event after the baseline in two pages and included a terminal checkpoint. `startHistoryId=1` returned HTTP 404. |
| Message and thread headers | Direct and thread metadata agreed on the original sample's RFC Message-ID. The reply's `In-Reply-To` matched it and its `References` included it. Resolve the relationship from headers. A live thread response presented the reply before the original. The original sample's Message-ID search returned its exact Gmail ID. |
| Controlled delivery | One approved Gmail API self-send returned HTTP 200 with Gmail message and thread IDs. Direct fetch by the returned Gmail ID confirmed both IDs, the Sent and Inbox labels, exact approved recipient, subject and plain-text body, and absence of attachments. |
| RFC Message-ID and Sent lookup | Gmail stored a different RFC Message-ID from the supplied synthetic `@example.invalid` ID. Searches for the supplied ID returned zero during the approximately 30-second observation window and on later reads, including a Trash-inclusive read. A generated negative control also returned zero. The stored ID returned one exact match with `labelIds=SENT` and `includeSpamTrash=true`. Earlier default-scope searches using the stored ID returned zero. First-index time was not established. |

For SEND-01, persist the Gmail response identifiers when available and verify the corresponding message against the approved snapshot. Keep the stable locally assigned RFC Message-ID for auditing and record any observed stored header separately. This test rules out treating a client-supplied RFC Message-ID as the sole recovery key. When transport may have accepted the message and the Gmail response IDs are unavailable, keep the attempt unresolved unless independent positive evidence identifies the exact approved message. Test alternative Message-ID formats with a separately approved send before relying on header preservation.
