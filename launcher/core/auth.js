// Microsoft account sign-in (device-code -> Xbox Live -> Minecraft).
// Microsoft sign-in needs an Azure app client ID that Mojang has approved for the Minecraft API.
const { postJson, postForm, getJson } = require('./net');
const store = require('./store');

const SCOPE = 'XboxLive.signin offline_access';
const MS = 'https://login.microsoftonline.com/consumers/oauth2/v2.0';

function publicAccount(a) {
  return a && { id: a.id, type: a.type, name: a.name, uuid: a.uuid, skinUrl: a.skinUrl || null };
}

function getAccounts() {
  const s = store.getAccounts();
  const authenticated = s.list.filter((a) => a.type === 'msa' && a.uuid
    && typeof a.mcToken === 'string' && a.mcToken
    && typeof a.msRefresh === 'string' && a.msRefresh
    && Number.isFinite(a.mcExpires));
  if (authenticated.length !== s.list.length) {
    s.list = authenticated;
    if (!authenticated.some((a) => a.id === s.selected)) s.selected = authenticated[0]?.id || null;
    store.saveAccounts(s);
  }
  return s;
}

function list() {
  const s = getAccounts();
  return { selected: s.selected, list: s.list.map(publicAccount) };
}

function upsert(acc) {
  const s = getAccounts();
  const i = s.list.findIndex((a) => a.id === acc.id);
  if (i >= 0) s.list[i] = acc; else s.list.push(acc);
  s.selected = acc.id;
  store.saveAccounts(s);
  return list();
}

function remove(id) {
  const s = getAccounts();
  s.list = s.list.filter((a) => a.id !== id);
  if (s.selected === id) s.selected = s.list[0]?.id || null;
  store.saveAccounts(s);
  return list();
}

function select(id) {
  const s = getAccounts();
  if (s.list.some((a) => a.id === id)) s.selected = id;
  store.saveAccounts(s);
  return list();
}

function clientId() {
  const id = store.getSettings().azureClientId.trim();
  if (!id) throw new Error('Add your Azure app client ID in Settings → Microsoft sign-in first.');
  return id;
}

async function minecraftProfile(token) {
  try {
    return await getJson('https://api.minecraftservices.com/minecraft/profile', {
      headers: { Authorization: 'Bearer ' + token },
    });
  } catch (error) {
    throw new Error(`Could not verify Minecraft: Java Edition ownership: ${error instanceof Error ? error.message : error}`);
  }
}

/** Step 1: returns { userCode, verificationUri, deviceCode, interval, expiresIn } */
async function startDeviceLogin() {
  const r = await postForm(`${MS}/devicecode`, { client_id: clientId(), scope: SCOPE });
  if (!r.ok) throw new Error(r.data.error_description || 'Could not start Microsoft sign-in.');
  return {
    userCode: r.data.user_code, verificationUri: r.data.verification_uri,
    deviceCode: r.data.device_code, interval: r.data.interval || 5, expiresIn: r.data.expires_in,
  };
}

/** Step 2: polls until the user finished signing in in the browser. */
async function finishDeviceLogin(deviceCode, interval, isCancelled) {
  let wait = interval * 1000;
  for (;;) {
    await new Promise((r) => setTimeout(r, wait));
    if (isCancelled()) throw new Error('Sign-in cancelled.');
    const r = await postForm(`${MS}/token`, {
      grant_type: 'urn:ietf:params:oauth:grant-type:device_code', client_id: clientId(), device_code: deviceCode,
    });
    if (r.ok) return completeWithMsToken(r.data);
    if (r.data.error === 'authorization_pending') continue;
    if (r.data.error === 'slow_down') { wait += 5000; continue; }
    throw new Error(r.data.error_description || r.data.error || 'Sign-in failed.');
  }
}

async function completeWithMsToken(ms) {
  const xbl = await postJson('https://user.auth.xboxlive.com/user/authenticate', {
    Properties: { AuthMethod: 'RPS', SiteName: 'user.auth.xboxlive.com', RpsTicket: 'd=' + ms.access_token },
    RelyingParty: 'http://auth.xboxlive.com', TokenType: 'JWT',
  });
  if (!xbl.ok) throw new Error('Xbox Live sign-in failed.');
  const uhs = xbl.data.DisplayClaims.xui[0].uhs;

  const xsts = await postJson('https://xsts.auth.xboxlive.com/xsts/authorize', {
    Properties: { SandboxId: 'RETAIL', UserTokens: [xbl.data.Token] },
    RelyingParty: 'rp://api.minecraftservices.com/', TokenType: 'JWT',
  });
  if (!xsts.ok) {
    const code = xsts.data.XErr;
    const msg = { 2148916233: 'This Microsoft account has no Xbox profile yet. Sign in once at minecraft.net.',
      2148916238: 'This is a child account. An adult must add it to a Microsoft family first.' }[code];
    throw new Error(msg || 'Xbox security token request failed.');
  }

  const mc = await postJson('https://api.minecraftservices.com/authentication/login_with_xbox', {
    identityToken: `XBL3.0 x=${uhs};${xsts.data.Token}`,
  });
  if (!mc.ok) {
    throw new Error(mc.status === 403
      ? 'Mojang has not approved this Azure app for the Minecraft API yet. Apply at aka.ms/mce-reviewappid.'
      : 'Minecraft sign-in failed.');
  }

  const profile = await minecraftProfile(mc.data.access_token);
  if (!profile?.id) throw new Error('This Microsoft account does not own Minecraft: Java Edition.');

  const uuid = profile.id.replace(/(.{8})(.{4})(.{4})(.{4})(.{12})/, '$1-$2-$3-$4-$5');
  const skin = profile.skins?.find((s) => s.state === 'ACTIVE')?.url || null;
  return upsert({
    id: 'msa:' + uuid, type: 'msa', name: profile.name, uuid, skinUrl: skin,
    xuid: uhs, msRefresh: ms.refresh_token, mcToken: mc.data.access_token,
    mcExpires: Date.now() + (mc.data.expires_in - 60) * 1000,
  });
}

/** Returns credentials for launching, refreshing Microsoft tokens if needed. */
async function credentialsFor(id, refreshed = false) {
  const acc = getAccounts().list.find((a) => a.id === id);
  if (!acc || acc.type !== 'msa') {
    throw new Error('Sign in with a Microsoft account that owns Minecraft: Java Edition before playing or joining a server.');
  }
  if (Date.now() > acc.mcExpires) {
    // Refresh at most once; a refresh that yields another account or a still-expired token must not loop.
    if (refreshed) throw new Error('Your Microsoft session could not be renewed. Remove the account and sign in again.');
    const r = await postForm(`${MS}/token`, {
      grant_type: 'refresh_token', client_id: clientId(), refresh_token: acc.msRefresh, scope: SCOPE,
    });
    if (!r.ok) throw new Error('Your Microsoft session expired. Remove the account and sign in again.');
    const after = await completeWithMsToken(r.data);
    if (after.selected !== id) {
      select(id);
      throw new Error('That sign-in belongs to a different Minecraft account. Sign in again with the correct account.');
    }
    return credentialsFor(id, true);
  }
  const profile = await minecraftProfile(acc.mcToken);
  const verifiedUuid = profile.id?.replace(/(.{8})(.{4})(.{4})(.{4})(.{12})/, '$1-$2-$3-$4-$5');
  if (!verifiedUuid || verifiedUuid.toLowerCase() !== acc.uuid.toLowerCase()) {
    throw new Error('Could not verify Minecraft: Java Edition ownership. Sign in again with the correct account.');
  }
  return { name: acc.name, uuid: acc.uuid, token: acc.mcToken, type: 'msa', xuid: acc.xuid };
}

/**
 * Credentials for Mojang's official demo. Type 'demo' is only accepted by launch() together with --demo,
 * so these can never start full play, and they carry no token.
 */
function demoCredentials() {
  return { name: 'Player', uuid: '00000000-0000-4000-8000-000000000000', token: '0', type: 'demo', xuid: '0' };
}

module.exports = { list, remove, select, startDeviceLogin, finishDeviceLogin, credentialsFor, demoCredentials };
