import { createHash, createPublicKey, randomBytes, verify } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { createInterface } from 'node:readline/promises';
import { setTimeout as delay } from 'node:timers/promises';

const callback = new URL('http://localhost:8765/oauth/google/callback');
const tokenUrl = 'https://oauth2.googleapis.com/token';
const gmailUrl = 'https://gmail.googleapis.com/gmail/v1/users/me';
const scopes = [
  'openid',
  'email',
  'https://www.googleapis.com/auth/gmail.readonly',
  'https://www.googleapis.com/auth/gmail.send',
];
const headers = ['Message-ID', 'In-Reply-To', 'References', 'From', 'To', 'Subject'];
const metadata = (fields) => [
  ['format', 'metadata'],
  ['fields', fields],
  ...headers.map((header) => ['metadataHeaders', header]),
];

function headerValue(message, name) {
  return message.payload?.headers?.find(
    (header) => header.name.toLowerCase() === name.toLowerCase(),
  )?.value;
}

async function request(url, options) {
  const response = await fetch(url, {
    ...options,
    redirect: 'error',
    signal: AbortSignal.timeout(15_000),
  });
  return { status: response.status, data: await response.json() };
}

function requireOk(result, operation) {
  if (result.status !== 200) throw new Error(`${operation} returned HTTP ${result.status}.`);
  return result.data;
}

async function getCode(authorize, state) {
  return new Promise((resolve, reject) => {
    const finish = (error, code) => {
      clearTimeout(timeout);
      server.close();
      if (error) reject(error);
      else resolve(code);
    };
    const server = createServer((req, res) => {
      if (!URL.canParse(req.url, callback)) {
        res.writeHead(400).end();
        return;
      }
      const url = new URL(req.url, callback);
      if (req.method !== 'GET' || url.origin !== callback.origin || url.pathname !== callback.pathname) {
        res.writeHead(404).end();
        return;
      }
      if (url.searchParams.get('state') !== state) {
        console.log('OAuth callback rejected due to state mismatch.');
        res.writeHead(400).end('State mismatch.');
        return;
      }
      const code = url.searchParams.get('code');
      res.writeHead(code ? 200 : 400, { 'Cache-Control': 'no-store' });
      res.end(code ? 'Callback received. Return to the terminal.' : 'Google authorization was denied.');
      finish(code ? undefined : new Error('Google authorization was denied.'), code);
    });
    const timeout = setTimeout(() => finish(new Error('OAuth callback timed out.')), 5 * 60_000);
    server.once('error', finish);
    server.listen(Number(callback.port), callback.hostname, () => {
      console.log(`Open this URL in a browser on this machine:\n${authorize}`);
    });
  });
}

async function validateIdentity(idToken, clientId, nonce, email) {
  const parts = idToken?.split('.') ?? [];
  if (parts.length !== 3) throw new Error('Google did not return an ID token.');
  const [headerPart, claimsPart, signature] = parts;
  const header = JSON.parse(Buffer.from(headerPart, 'base64url'));
  const claims = JSON.parse(Buffer.from(claimsPart, 'base64url'));
  const { keys } = requireOk(
    await request('https://www.googleapis.com/oauth2/v3/certs'),
    'Google signing keys',
  );
  const key = keys.find(({ kid, kty }) => kid === header.kid && kty === 'RSA');
  const validSignature = header.alg === 'RS256' && key && verify(
    'RSA-SHA256',
    Buffer.from(`${headerPart}.${claimsPart}`),
    createPublicKey({ key, format: 'jwk' }),
    Buffer.from(signature, 'base64url'),
  );
  if (!validSignature || !['https://accounts.google.com', 'accounts.google.com'].includes(claims.iss)
    || claims.aud !== clientId || !Number.isFinite(claims.exp) || claims.exp <= Date.now() / 1000
    || claims.nonce !== nonce || typeof claims.sub !== 'string' || !claims.sub) {
    throw new Error('Google ID token validation failed.');
  }
  if (claims.email_verified !== true || claims.email?.toLowerCase() !== email) {
    throw new Error('The Google identity failed the test mailbox allowlist.');
  }
}

async function authorize(credentialPath, email) {
  const { web } = JSON.parse(await readFile(credentialPath, 'utf8'));
  if (!web?.client_id || !web.client_secret) throw new Error('Expected Google Web application client JSON.');
  const state = randomBytes(32).toString('base64url');
  const nonce = randomBytes(32).toString('base64url');
  const verifier = randomBytes(32).toString('base64url');
  const params = new URLSearchParams({
    client_id: web.client_id,
    redirect_uri: callback.href,
    response_type: 'code',
    access_type: 'offline',
    scope: scopes.join(' '),
    state,
    nonce,
    code_challenge: createHash('sha256').update(verifier).digest('base64url'),
    code_challenge_method: 'S256',
  });
  if (process.argv.includes('--consent')) params.set('prompt', 'consent');
  const code = await getCode(`https://accounts.google.com/o/oauth2/v2/auth?${params}`, state);
  const token = async (fields) => requireOk(await request(tokenUrl, {
    method: 'POST',
    body: new URLSearchParams({
      client_id: web.client_id,
      client_secret: web.client_secret,
      ...fields,
    }),
  }), 'Token endpoint');
  const grant = await token({
    grant_type: 'authorization_code',
    code,
    redirect_uri: callback.href,
    code_verifier: verifier,
  });
  await validateIdentity(grant.id_token, web.client_id, nonce, email);
  console.log('Accepted the verified Google test mailbox identity.');
  const granted = new Set(grant.scope?.split(' ') ?? []);
  console.log(`Gmail read granted: ${granted.has(scopes[2])}. Gmail send granted: ${granted.has(scopes[3])}.`);
  if (!granted.has(scopes[2])) throw new Error('Gmail read access is required for the sample checks.');
  console.log(`Authorization code exchange returned a refresh token: ${Boolean(grant.refresh_token)}.`);
  if (!grant.refresh_token) {
    console.log('Using the access token from this grant. Use --consent to check a fresh offline grant.');
    return grant.access_token;
  }
  const refreshed = await token({ grant_type: 'refresh_token', refresh_token: grant.refresh_token });
  if (!refreshed.access_token) throw new Error('Refresh returned no access token.');
  console.log(`Refresh returned an access token. Replacement refresh token present: ${Boolean(refreshed.refresh_token)}.`);
  return refreshed.access_token;
}

function gmailReader(accessToken) {
  return (path, entries = []) => {
    const query = new URLSearchParams(entries);
    return request(`${gmailUrl}/${path}?${query}`, {
      headers: { Authorization: `Bearer ${accessToken}` },
    });
  };
}

async function paginate(gmail, resource, params, collection) {
  const items = [];
  const seenTokens = new Set();
  let pageToken;
  let historyId;
  do {
    const query = pageToken ? [...params, ['pageToken', pageToken]] : params;
    const page = requireOk(await gmail(resource, query), resource);
    items.push(...(page[collection] ?? []));
    historyId = page.historyId;
    pageToken = page.nextPageToken;
    if (seenTokens.has(pageToken) || seenTokens.size >= 12) {
      throw new Error(`Pagination limit reached for ${resource}.`);
    }
    seenTokens.add(pageToken);
  } while (pageToken);
  return { items, pages: seenTokens.size, historyId };
}

async function checkSample(gmail, input) {
  const labelName = (await input.question('Dedicated synthetic label name: ')).trim();
  if (!labelName.startsWith('JobberIO-VAL-01-')) throw new Error('Use a dedicated JobberIO-VAL-01- label.');
  const profile = requireOk(await gmail('profile', [['fields', 'historyId']]), 'Gmail profile');
  const { labels } = requireOk(await gmail('labels', [['fields', 'labels(id,name)']]), 'Gmail labels');
  const labelId = labels.find(({ name }) => name === labelName)?.id;
  if (!labelId) throw new Error('The dedicated label was not found.');

  const afterSeconds = Math.floor(Date.now() / 1000) - 7 * 86_400;
  const trashFilter = process.argv.includes('--include-trash') ? [['includeSpamTrash', 'true']] : [];
  const listSample = () => paginate(gmail, 'messages', [
    ['labelIds', labelId], ['q', `after:${afterSeconds}`],
    ['maxResults', '1'], ...trashFilter,
  ], 'messages');
  const before = await listSample();
  console.log(`Historical scan: ${before.items.length} messages, ${before.pages} pages.`);
  if (before.items.length !== 2 || before.pages < 2 || before.items[0].threadId !== before.items[1].threadId) {
    throw new Error('Expected a synthetic original and reply across at least two pages.');
  }
  await input.question('In Gmail, apply the dedicated label to the third synthetic message. Press Enter after saving it. ');
  const originalIds = new Set(before.items.map(({ id }) => id));
  let history;
  let candidates;
  let scanMatches = false;
  for (let attempt = 0; attempt < 6; attempt += 1) {
    history = await paginate(gmail, 'history', [
      ['labelId', labelId], ['startHistoryId', profile.historyId], ['maxResults', '1'],
    ], 'history');
    candidates = new Set(history.items.flatMap((event) => event.labelsAdded ?? [])
      .filter(({ message, labelIds }) => message?.id && !originalIds.has(message.id) && labelIds?.includes(labelId))
      .map(({ message }) => message.id));
    const after = await listSample();
    const added = after.items.filter(({ id }) => !originalIds.has(id));
    scanMatches = after.items.length === 3 && added.length === 1 && candidates.has(added[0].id);
    if (scanMatches || candidates.size > 1) break;
    if (attempt < 5) await delay(2_000);
  }
  console.log(`Filtered history: ${history.pages} pages, late label event matched: ${candidates.size === 1}, terminal checkpoint present: ${Boolean(history.historyId)}.`);
  console.log(`Historical listing reflected the late label: ${scanMatches}.`);
  const invalid = await gmail('history', [['labelId', labelId], ['startHistoryId', '1']]);
  console.log(`Invalid checkpoint returned HTTP ${invalid.status}.`);

  const messageFields = 'id,threadId,labelIds,payload(headers)';
  if (candidates.size === 1) {
    const [lateId] = candidates;
    const message = requireOk(await gmail(
      `messages/${encodeURIComponent(lateId)}`, metadata(messageFields),
    ), 'Message metadata');
    if (!message.labelIds?.includes(labelId) || !headerValue(message, 'Message-ID')) {
      throw new Error('Late message metadata did not include the test label and RFC Message-ID.');
    }
  }
  const thread = requireOk(await gmail(
    `threads/${encodeURIComponent(before.items[0].threadId)}`, metadata(`id,messages(${messageFields})`),
  ), 'Thread metadata');
  if (thread.messages?.length !== 2 || !thread.messages.every((entry) => originalIds.has(entry.id))) {
    throw new Error('Controlled thread membership differed from the sample.');
  }
  const [first, second] = thread.messages;
  const firstParent = headerValue(first, 'In-Reply-To');
  const firstIsReply = firstParent && firstParent === headerValue(second, 'Message-ID');
  const [original, reply] = firstIsReply ? [second, first] : [first, second];
  const originalMessage = requireOk(await gmail(
    `messages/${encodeURIComponent(original.id)}`, metadata(messageFields),
  ), 'Original message metadata');
  const rfcId = headerValue(original, 'Message-ID');
  const originalMatches = Boolean(rfcId) && headerValue(originalMessage, 'Message-ID') === rfcId;
  const replyMatches = Boolean(rfcId) && headerValue(reply, 'In-Reply-To') === rfcId;
  const referencesMatch = Boolean(rfcId) && (headerValue(reply, 'References') ?? '').split(/\s+/).includes(rfcId);
  console.log(`Message and thread Message-ID matched: ${originalMatches}. In-Reply-To matched: ${replyMatches}. References included the original ID: ${referencesMatch}.`);
  if (!originalMatches || !replyMatches || !referencesMatch) {
    throw new Error('A message or thread header differed from the controlled sample expectation.');
  }
  const indexed = await paginate(gmail, 'messages', [
    ['labelIds', labelId], ['q', `rfc822msgid:${rfcId.replace(/^<|>$/g, '')}`],
    ['maxResults', '10'],
  ], 'messages');
  console.log(`Original sample Message-ID search: ${indexed.items.length} candidates. Exact Gmail message match: ${indexed.items.length === 1 && indexed.items[0].id === original.id}.`);
  if (candidates.size !== 1 || !history.historyId || invalid.status !== 404 || !scanMatches) {
    throw new Error('A historical listing or checkpoint check differed from the controlled sample expectation.');
  }
}

async function checkSent(gmail, input) {
  const rfcId = (await input.question('Approved synthetic Sent sample RFC Message-ID (Enter to skip): ')).trim();
  if (!rfcId) return;
  if (!/^<[^<>\s@]+@[^<>\s@]+>$/.test(rfcId)) throw new Error('Enter one bracketed RFC Message-ID.');
  const search = (id) => paginate(gmail, 'messages', [
    ['labelIds', 'SENT'], ['q', `rfc822msgid:${id.replace(/^<|>$/g, '')}`],
    ['includeSpamTrash', 'true'], ['maxResults', '10'],
  ], 'messages');
  const missing = await search(`<${randomBytes(16).toString('hex')}@example.invalid>`);
  const found = await search(rfcId);
  let matchingHeaders = 0;
  for (const { id } of found.items) {
    const candidate = requireOk(await gmail(
      `messages/${encodeURIComponent(id)}`, metadata('id,labelIds,payload(headers)'),
    ), 'Sent metadata');
    if (candidate.labelIds?.includes('SENT') && headerValue(candidate, 'Message-ID') === rfcId) matchingHeaders += 1;
  }
  console.log(`Sent search: ${found.items.length} candidates, ${matchingHeaders} exact Sent header matches. Negative control: ${missing.items.length} candidates.`);
  if (found.items.length !== 1 || matchingHeaders !== 1 || missing.items.length !== 0) {
    throw new Error('Sent search did not return one exact synthetic match and an empty negative control.');
  }
}

async function main() {
  const credentialPath = process.argv[2];
  if (!credentialPath || credentialPath.startsWith('--')) {
    console.log('Usage: node scripts/val-01-gmail.mjs PATH_TO_CLIENT_JSON [--consent] [--include-trash]');
    process.exitCode = 1;
    return;
  }
  const input = createInterface({ input: process.stdin, output: process.stdout });
  try {
    const email = (await input.question('Allowed synthetic Gmail account: ')).trim().toLowerCase();
    if (!email.includes('@')) throw new Error('Enter the exact address of the controlled mailbox.');
    const accessToken = await authorize(credentialPath, email);
    const gmail = gmailReader(accessToken);
    if ((await input.question('Run the dedicated synthetic label and history checks? [y/N] ')).trim().toLowerCase() === 'y') {
      await checkSample(gmail, input);
    }
    await checkSent(gmail, input);
  } finally {
    input.close();
  }
}

main().catch((error) => {
  if (error.code === 'EADDRINUSE') {
    console.error('Local OAuth callback port 8765 is already in use.');
  } else if (error.code === 'EACCES' || error.code === 'EPERM') {
    console.error('The local process could not open the credential file or listen for the callback.');
  } else if (error instanceof SyntaxError || error instanceof TypeError || error.code) {
    console.error('Validation failed due to a malformed response, local configuration, or network error.');
  } else {
    console.error(error.message);
  }
  process.exitCode = 1;
});
