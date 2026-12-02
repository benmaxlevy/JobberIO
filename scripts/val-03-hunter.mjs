import { readFile, open } from 'node:fs/promises';

async function request(endpoint, params = {}) {
  const url = new URL(endpoint, 'https://api.hunter.io/v2/');
  url.search = new URLSearchParams(params);
  const response = await fetch(url, {
    headers: { 'X-API-KEY': process.env.HUNTER_API_KEY.trim() },
    redirect: 'error',
    signal: AbortSignal.timeout(20_000),
  });
  return { response, body: await response.json() };
}

async function account() {
  const { response, body } = await request('account');
  if (!response.ok) throw new Error(`Hunter account check returned HTTP ${response.status}.`);
  const requests = body?.data?.requests;
  const pool = requests?.credits ?? requests?.searches;
  return {
    free: /^(free|free plan)$/i.test(body?.data?.plan_name ?? ''),
    unit: requests?.credits ? 'credit' : 'search',
    remaining: pool?.remaining,
    used: pool?.used,
  };
}

async function main() {
  const [input, capArg, output, ...extra] = process.argv.slice(2);
  const cap = Number(capArg);
  if (!input || !output || !Number.isInteger(cap) || cap < 1 || cap > 10 || extra.length) {
    throw new Error('Usage: node --env-file=.env scripts/val-03-hunter.mjs SAMPLE.json LOOKUP_CAP PRIVATE_OUTPUT.jsonl');
  }
  if (!process.env.HUNTER_API_KEY?.trim()) throw new Error('Set HUNTER_API_KEY.');
  const sample = JSON.parse(await readFile(input, 'utf8'));
  if (!Array.isArray(sample) || !sample.length || sample.length > cap) {
    throw new Error('Provide a nonempty approved sample within the lookup cap.');
  }
  const plan = sample.map(contact => {
    const { domain, first_name, last_name, linkedin_handle } = contact ?? {};
    const name = [first_name, last_name].every(value => typeof value === 'string' && value.trim());
    if (typeof domain !== 'string' || !/^[a-z0-9-]+(?:\.[a-z0-9-]+)+$/i.test(domain)) {
      throw new Error('Each contact needs a validated employer domain.');
    }
    if (linkedin_handle !== undefined) {
      if (typeof linkedin_handle !== 'string' || !/^[\p{L}\p{N}_-]+$/u.test(linkedin_handle) ||
          first_name !== undefined || last_name !== undefined) {
        throw new Error('Supply a standalone LinkedIn handle or first and last names.');
      }
      return { domain, params: { linkedin_handle } };
    }
    if (!name) throw new Error('Supply first and last names for a domain lookup.');
    return { domain, params: { domain, first_name: first_name.trim(), last_name: last_name.trim() } };
  });

  const log = await open(output, 'wx', 0o600);
  const record = async entry => {
    await log.writeFile(JSON.stringify(entry) + '\n');
    await log.sync();
  };
  try {
    const before = await account();
    await record({ before, cap });
    if (!before.free || !Number.isFinite(before.remaining) || before.remaining < plan.length) {
      throw new Error('The free plan and sufficient included credits are required for this validation.');
    }

    try {
      for (const [index, { domain, params }] of plan.entries()) {
        const attempt = index + 1;
        await record({ attempt, identifier: params.linkedin_handle ? 'linkedin_handle' : 'name_and_domain' });
        const { response, body } = await request('email-finder', params);
        const data = body?.data;
        const email = typeof data?.email === 'string' && data.email.includes('@') ? data.email : undefined;
        const errorIds = Array.isArray(body?.errors) ? body.errors.map(error => error.id) : [];
        await record({
          attempt,
          status: response.status,
          errorIds,
          creditsUsed: response.headers.get('x-credits-used'),
          creditsUnit: response.headers.get('x-credits-unit'),
          retryAfter: response.headers.get('retry-after'),
          addressFound: Boolean(email),
          employerDomainMatch: email ? email.split('@').at(-1).toLowerCase() === domain.toLowerCase() : null,
          score: data?.score,
          verification: data?.verification?.status,
          verificationDatePresent: Boolean(data?.verification?.date),
          provenance: data?.provenance,
          sourceCount: Array.isArray(data?.sources) ? data.sources.length : null,
          emailField: data?.email === null ? 'null' : typeof data?.email,
        });
        const noResult = response.status === 404 && errorIds.includes('not_found');
        const foundOrEmpty = response.status === 200 && (email || data?.email === null);
        if (!noResult && !foundOrEmpty) {
          throw new Error(`Hunter returned HTTP ${response.status} or an unexpected response. Run stopped.`);
        }
      }
    } finally {
      await record({ after: await account() });
    }
  } finally {
    await log.close();
  }
}

main().catch(error => {
  console.error(error instanceof SyntaxError ? 'Could not parse JSON.'
    : error instanceof TypeError || error.name === 'TimeoutError' ? 'Hunter request failed. Reconcile the private log before retrying.'
    : error.code ? `Local file operation failed (${error.code}).` : error.message);
  process.exitCode = 1;
});
