# VAL-03 Hunter identifiers, coverage, and quotas

On 2026-12-02 the user approved four Email Finder lookups from the VAL-02 shortlists, one per application, with a cap of four included credits and $0 in new spending. The free-plan key authenticated successfully and executed both identifier forms. The account reported 50 included credits before the run and 47 after. Per-request headers accounted for all three credits used.

| Identifier | HTTP | Verification | Score | Employer domain | Credits |
| --- | --- | --- | --- | --- | --- |
| LinkedIn handle | 404 `not_found` | — | — | — | 0 |
| First and last name + domain | 200 | `valid` | 98 | Match | 1 |
| First and last name + domain | 200 | `accept_all` | 83 | Match | 1 |
| LinkedIn handle | 200 | `accept_all` | 70 | Match | 1 |

Three of four contacts had an address, one of four had a `valid` address, two of four required verification review, and one of four required the manual-entry path. Each successful response included a verification date and provenance. Two were inferred and one was found. The Honeywell shortlist supplied a recruiter supporting the parent company whose aerospace assignment remained unverified. A domain match establishes agreement with the expected email domain for this check. Current employment and role assignment still require separate evidence. The sample is too small to rank identifier methods by coverage.

## Provider contract and product behavior

- Email Finder accepts first and last name or full name with a domain or company name. A standalone LinkedIn handle also works. This run verified first and last name with the expected employer domain and standalone handles. Prefer those two observed inputs for selected contacts, with employer evidence and a check for an already usable address before transport. [Hunter Email Finder](https://hunter.io/api-documentation/v2#email-finder)
- Carry the verification status, date, score, and source provenance independently. Require explicit review for `accept_all`, `unknown`, and unrecognized statuses. A high score does not resolve a verification or employer mismatch. [Hunter Email Finder](https://hunter.io/api-documentation/v2#email-finder)
- Map the observed Finder `404 not_found` to manual entry. Let the user save an independently sourced address with manual provenance. When quota is exhausted, offer the same recovery without another automatic request. For uncertain addresses, let the user review the candidate or supply their own. These recovery outcomes are specified by the [enrichment states](https://www.figma.com/design/xjnGqbncMfcOiOAqbwnidi/JobberIO?node-id=15-646), [quota state](https://www.figma.com/design/xjnGqbncMfcOiOAqbwnidi/JobberIO?node-id=10-4519), and [manual entry design](https://www.figma.com/design/xjnGqbncMfcOiOAqbwnidi/JobberIO?node-id=10-4212). UI persistence remains for the enrichment feature.
- Hunter publishes default Finder limits of 15 requests per second and 500 per minute. Its general API reference documents HTTP 403 for rate limiting, 429 for exhausted usage, and 401 for invalid credentials. These failures were simulated in the fixtures. The run stayed within quota and did not probe the account-specific rate ceiling. [Hunter API errors](https://hunter.io/api-documentation/v2#errors), [Hunter API limits](https://help.hunter.io/en/articles/1970956-hunter-api)
- Use the free Account Information call to read the shared `requests.credits` pool when present or `requests.searches` for a split quota. Use `X-Credits-Used` and `X-Credits-Unit` for request accounting. Reconcile missing or ambiguous usage before retrying. Finder includes verification in the lookup. [Hunter Account Information](https://hunter.io/api-documentation/v2#account-information), [Hunter credit accounting](https://help.hunter.io/en/articles/15921145-faqs-about-finding-emails-in-hunter)

## Reproduce

Create a private JSON array of approved contacts. Each entry requires an expected employer `domain` and either `first_name` plus `last_name`, or `linkedin_handle`. Use a fresh private output path and the explicit approved lookup cap.

```sh
node --env-file=.env scripts/val-03-hunter.mjs /tmp/hunter-approved.json 4 /tmp/hunter-results.jsonl
```

The runner checks free-plan capacity, makes sequential lookups without retries, and records anonymized outcomes and account snapshots. The [fixtures](fixtures/val-03-hunter.json) replace real addresses and verification dates and include simulated responses for unobserved failures.
