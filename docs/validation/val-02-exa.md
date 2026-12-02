# VAL-02 Exa discovery and research

The user approved four applications, an initial cap of 20 searches using available free credits, and a five-request correction for one employer. All 25 requests returned HTTP 200 on 2026-12-02. All 250 results included highlights. Exa estimated $0.175 across both runs, including $0.035 for the correction. The account owner confirmed the dashboard usage check. Exact balances, rate allowance, and billed totals are not recorded. The sample covers software engineering roles and is too narrow to generalize across functions or company sizes.

## Live findings

| Measure | Observation |
| --- | --- |
| Official domain | 4 of 4 employers were resolved after correcting an employer inferred from a shared job-board site label. Direct requisition metadata identified the intended employer, and a corrected search located its official domain. The initial misidentified results were excluded from shortlist and duplicate measurements. |
| Exact first-party posting | 1 of 4 matched the approved requisition on a first-party site. The other three had third-party matches by job title and employer, with weaker requisition evidence. |
| Profile evidence | Ten shortlisted contacts had text supporting technical recruiting, early-career relevance, or direct team relevance. One recruiter supports the parent company and their assignment to the aerospace business is unverified. This is a shortlist observation. Current employment was not independently verified. |
| Duplicate profile URLs | 9 repeat occurrences across 102 candidate profile occurrences, after URL normalization within each application. One additional pairing appears to represent the same person across two sources. |
| User-accepted coverage | The user approved the revised Affirm shortlist after flagging the initial shortlist as too senior. The revised list elevated hands-on technical recruiters and an engineering manager with direct disputes experience. The user also approved the Honeywell shortlist after the corrected run and confirmed that the Oracle and Salesforce shortlists were suitable. All four applications had a user-accepted shortlist. Individual contact selections were not recorded. |

### Provisional discovery defaults

Resolve employer identity from official requisition metadata before searching for people. Shared job-board tenant labels can be ambiguous. When there is an approved job URL, look up that URL directly first and use Exa Search as a fallback. Keep requisition, role, location, and source provenance visible for ambiguous matches.

Start with a reusable employer recruiting query and a role-specific query that names the hiring function, geography, or career stage. For early-career roles, prioritize hands-on recruiters, sourcers, and first-line managers with role or team evidence. Downrank broad recruiting executives when their evidence lacks a direct connection to the role. Use a third query when the initial results lack relevant candidates. Canonicalize profile URLs before ranking and review cross-source identity matches. Keep employer freshness review tied to evidence of a current role. The searches had zero identical query reuse across the sample and correction. Reuse of company evidence across applications should be evaluated with repeat employers before adopting a cache lifetime.

## API contract

The runner uses `POST https://api.exa.ai/search` with `x-api-key`, Auto search, and inline highlights. The documented result count defaults to ten. Use returned URLs, titles, highlights, and published dates as evidence where present. Published date refers to the page, and current employment needs explicit evidence. The optional `costDollars.total` is Exa's estimate. Reconcile billed usage separately. [Exa Search reference](https://exa.ai/docs/reference/search)

Record private before and after usage and confirm available credits, overage settings, and the rate or spending limits for the key before a live run. The Exa dashboard provides account evidence. The Team Management endpoints for credits and key usage require a separate service key and team access. [Exa dashboard](https://dashboard.exa.ai/), [Team credits reference](https://exa.ai/docs/reference/team-management/get-team-credits), [Key usage reference](https://exa.ai/docs/reference/team-management/get-api-key-usage)

## Run the approved sample

Use about ten approved applications across company sizes and roles. Save the JSON array and output outside the checkout in a private directory. Give each row `company`, `role`, and optional `location`, `requisition`, and `jobUrl` values. Use public job facts and clean public posting URLs. Keep email, résumé content, and applicant identifiers out of the sample.

Run from the repository root with Node.js 24 and `EXA_API_KEY` set in the ignored `.env`. The following example uses a 50-request cap for ten applications.

```sh
node --env-file=.env scripts/val-02-exa.mjs /private/approved-sample.json 50 /private/exa-results.jsonl
```

The runner plans up to five searches per application, refuses a plan exceeding the cap, and reuses identical queries within the run. It records attempts before each request, writes results with owner-only permissions, and stops on the first transport, HTTP, or response-shape failure. An attempt without a response should be reconciled against account usage before a rerun. Keep the output private. The [synthetic response fixture](fixtures/exa-search.json) demonstrates response shapes without retaining provider data.

## Review evidence

| Measure | Scoring rule |
| --- | --- |
| User-accepted coverage | Applications with at least one contact the user selects divided by evaluated applications. Track unreviewed applications separately. |
| Useful profile evidence | Unique candidate profiles with source text supporting role or team relevance divided by unique candidate profiles reviewed. |
| Employer freshness | Unique candidate profiles with evidence of current employment divided by unique candidate profiles reviewed. Record former and unknown separately. |
| Duplicate profiles | Repeat occurrences beyond the first per application divided by candidate occurrences. Strip tracking parameters and fragments, then verify identity across different source URLs manually. |
| Official domain resolution | Applications where a retrieved domain matches the employer's official site divided by applications reviewed. Record ambiguous and missing results. |
| Posting resolution | Applications where a retrieved posting matches company, role, and known location or requisition divided by applications reviewed. Record ambiguous, missing, and closed postings. |

The rubric covers the evidence exposed by the [discovery](https://www.figma.com/design/xjnGqbncMfcOiOAqbwnidi/JobberIO?node-id=10-3027), [application overview](https://www.figma.com/design/xjnGqbncMfcOiOAqbwnidi/JobberIO?node-id=10-436), [domain review](https://www.figma.com/design/xjnGqbncMfcOiOAqbwnidi/JobberIO?node-id=10-11486), and [Exa settings](https://www.figma.com/design/xjnGqbncMfcOiOAqbwnidi/JobberIO?node-id=10-14929) designs.

Compare accepted contacts by query family. Measure exact-query reuse, then estimate reuse of verified company domains and company-wide recruiting results across roles. Keep job-posting evidence scoped to the application. Decide on initial queries and company cache freshness after reviewing incremental accepted contacts and stale evidence. Until then, keep paid automation disabled and retain manual entry.
