import { readFile, open } from 'node:fs/promises';

function plan(applications) {
  if (!Array.isArray(applications) || !applications.length || applications.length > 12) {
    throw new Error('Supply 1–12 approved applications.');
  }
  return applications.flatMap(({ company, role, location, requisition, jobUrl }, index) => {
    if (![company, role].every(value => typeof value === 'string' && value.trim()) ||
        ![location, requisition, jobUrl].every(value => value === undefined || typeof value === 'string')) {
      throw new Error('Supply company and role strings, with optional location, requisition, and jobUrl strings.');
    }
    if (jobUrl) {
      const url = URL.parse(jobUrl);
      if (url?.protocol !== 'https:' || url.username || url.password || url.search || url.hash) {
        throw new Error('Supply a public HTTPS jobUrl without credentials, query, or fragment.');
      }
    }
    const job = [role, location, requisition].filter(Boolean).join(' ');
    return Object.entries({
      company: `Prefer a specific primary or official answer page. Official website for ${company} hiring for ${job}`,
      job: `Official ${company} careers posting for ${job}${jobUrl ? ` matching ${jobUrl}` : ''}`,
      recruiting: `Current talent acquisition or recruiting team members at ${company}`,
      function: `Current team leads at ${company} in the function that hires for ${role}`,
      specialist: `Current ${company} recruiters specializing in hiring for ${role}`,
    }).map(([kind, query]) => ({ application: index + 1, kind, query }));
  });
}

async function main() {
  const [input, capArg, output, ...extra] = process.argv.slice(2);
  const cap = Number(capArg);
  if (!input || !output || !Number.isInteger(cap) || cap < 1 || cap > 60 || extra.length) {
    throw new Error('Usage: node --env-file=.env scripts/val-02-exa.mjs SAMPLE.json REQUEST_CAP PRIVATE_OUTPUT.jsonl');
  }
  const key = process.env.EXA_API_KEY?.trim();
  if (!key) throw new Error('Set EXA_API_KEY before running live validation.');
  const requests = plan(JSON.parse(await readFile(input, 'utf8')));
  const requestsByQuery = Map.groupBy(requests, request => request.query);
  if (requestsByQuery.size > cap) {
    throw new Error(`Plan needs ${requestsByQuery.size} requests, exceeding the cap of ${cap}.`);
  }

  const log = await open(output, 'wx', 0o600);
  let attempts = 0;
  let reportedCost = 0;
  let unreportedCost = 0;
  async function record(entry) {
    await log.writeFile(JSON.stringify(entry) + '\n');
    await log.sync();
  }
  try {
    for (const [query, matches] of requestsByQuery) {
      const attempt = ++attempts;
      const { kind } = matches[0];
      await record({ attempt, kind, applications: matches.map(match => match.application), query });
      let response;
      let payload;
      try {
        response = await fetch('https://api.exa.ai/search', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'x-api-key': key },
          body: JSON.stringify({ query, type: 'auto', contents: { highlights: true } }),
          redirect: 'error',
          signal: AbortSignal.timeout(20_000),
        });
        payload = await response.json();
      } catch {
        unreportedCost++;
        await record({ attempt, status: response?.status, outcome: 'unknown' });
        throw new Error('Exa response could not be read. Reconcile this attempt before rerunning.');
      }
      const cost = payload?.costDollars?.total;
      if (Number.isFinite(cost)) reportedCost += cost;
      else unreportedCost++;
      const results = payload?.results;
      await record({
        attempt,
        status: response.status,
        requestId: payload?.requestId,
        resolvedSearchType: payload?.resolvedSearchType,
        reportedCost: cost,
        results: Array.isArray(results) ? results.map(({ url, title, highlights, publishedDate }) => ({
          url, title, highlights, publishedDate,
        })) : undefined,
      });
      if (!response.ok || !Array.isArray(results)) {
        throw new Error(`Exa returned HTTP ${response.status} or an unexpected result shape. Run stopped.`);
      }
    }
  } finally {
    await log.close();
    console.log(JSON.stringify({
      attempts, reusedQueries: requests.length - requestsByQuery.size, reportedCost, unreportedCost,
    }));
  }
}

main().catch(error => {
  console.error(error.code ? `Local file operation failed (${error.code}).`
    : error instanceof SyntaxError ? 'Input must be valid JSON.' : error.message);
  process.exitCode = 1;
});
