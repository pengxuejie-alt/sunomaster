import crypto from "crypto";
import fs from "fs";
import path from "path";

const MCP_URL = "https://api.suno.com/mcp";
const RESOURCE_METADATA = "https://api.suno.com/.well-known/oauth-protected-resource/mcp";
const SCOPES = ["profile:read", "offline_access", "api:v0", "credits:spend", "library:read", "library:write"];
const STATE_MS = 10 * 60 * 1000;
const CHECK_MS = 2 * 60 * 1000;
const ACCOUNT_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function accountKey(userId) {
  const id = String(userId || "");
  if (!ACCOUNT_ID.test(id)) {
    const error = new Error("请先登录本站账号");
    error.status = 401;
    error.code = "login";
    throw error;
  }
  return id;
}

function publicBase() {
  const configured = String(process.env.PUBLIC_URL || "").trim();
  if (configured) return configured.replace(/\/+$/, "");
  const port = Number(process.env.PORT) || 3800;
  return `http://127.0.0.1:${port}`;
}

function redirectUri() {
  return `${publicBase()}/api/suno/oauth/callback`;
}

function metadataUrl() {
  return `${publicBase()}/oauth/suno-client.json`;
}

function useMetadataClient() {
  return publicBase().startsWith("https://");
}

function readJson(file, fallback) {
  try {
    const data = JSON.parse(fs.readFileSync(file, "utf8"));
    return data && typeof data === "object" ? data : fallback;
  } catch {
    return fallback;
  }
}

function writeJson(file, data) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const temp = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(temp, `${JSON.stringify(data, null, 2)}\n`);
  try {
    fs.renameSync(temp, file);
  } catch {
    fs.copyFileSync(temp, file);
    fs.unlinkSync(temp);
  }
}

function bindKey(file) {
  const fromEnv = String(process.env.SUNO_BIND_KEY || "").trim();
  if (/^[0-9a-f]{64}$/i.test(fromEnv)) return Buffer.from(fromEnv, "hex");
  try {
    const existing = fs.readFileSync(file);
    if (existing.length === 32) return existing;
  } catch { /* 第一次绑定才生成密钥 */ }
  const key = crypto.randomBytes(32);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, key, { mode: 0o600 });
  return key;
}

function seal(key, value) {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", key, iv);
  const data = Buffer.concat([cipher.update(String(value), "utf8"), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), data]).toString("base64url");
}

function open(key, value) {
  const raw = Buffer.from(String(value || ""), "base64url");
  if (raw.length < 29) return "";
  const decipher = crypto.createDecipheriv("aes-256-gcm", key, raw.subarray(0, 12));
  decipher.setAuthTag(raw.subarray(12, 28));
  return Buffer.concat([decipher.update(raw.subarray(28)), decipher.final()]).toString("utf8");
}

function cleanText(value, max) {
  return String(value || "").replace(/[\u0000-\u001f<>]/g, "").replace(/\s+/g, " ").trim().slice(0, max);
}

function claimsOf(token) {
  const parts = String(token || "").split(".");
  if (parts.length !== 3) return {};
  try {
    const data = JSON.parse(Buffer.from(parts[1], "base64url").toString("utf8"));
    return data && typeof data === "object" ? data : {};
  } catch {
    return {};
  }
}

function identityFrom(tokens) {
  const claims = { ...claimsOf(tokens.access_token), ...claimsOf(tokens.id_token) };
  const email = cleanText(claims.email, 120).toLowerCase();
  return {
    name: cleanText(claims.name || claims.preferred_username || claims.handle || claims.username, 80),
    email: /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ? email : "",
    subject: cleanText(claims.sub, 200),
  };
}

function pkce() {
  const verifier = crypto.randomBytes(32).toString("base64url");
  const challenge = crypto.createHash("sha256").update(verifier).digest("base64url");
  return { verifier, challenge };
}

async function readError(response) {
  const data = await response.json().catch(() => ({}));
  const code = cleanText(data.error, 80);
  return code || `http_${response.status}`;
}

export function createSuno(rootDir, sessionUser) {
  const storeFile = path.join(rootDir, "data", "suno-bindings.json");
  const stateFile = path.join(rootDir, "data", "suno-oauth-states.json");
  const key = bindKey(path.join(rootDir, "data", "suno-bind.key"));
  const attempts = new Map();
  let metadata = null;

  function blocked(name) {
    const now = Date.now();
    let row = attempts.get(name);
    if (!row || row.reset < now) {
      row = { count: 0, reset: now + 10 * 60 * 1000 };
      attempts.set(name, row);
    }
    return row.count >= 8;
  }

  function failAttempt(name) {
    const row = attempts.get(name);
    if (row) row.count += 1;
  }

  function readStore() {
    const data = readJson(storeFile, {});
    return {
      client: data.client && typeof data.client === "object" ? data.client : null,
      bindings: data.bindings && typeof data.bindings === "object" ? data.bindings : {},
    };
  }

  function redirectAccount(res, query) {
    res.redirect(303, `/account?${query}`);
  }

  function clientDocument() {
    const id = metadataUrl();
    return {
      client_id: id,
      client_name: "SunoMaster",
      client_uri: publicBase(),
      redirect_uris: [redirectUri()],
      grant_types: ["authorization_code", "refresh_token"],
      response_types: ["code"],
      token_endpoint_auth_method: "none",
      application_type: "web",
      scope: SCOPES.join(" "),
    };
  }

  function clientMetadata(_req, res) {
    res.setHeader("Cache-Control", "no-store");
    res.json(clientDocument());
  }

  async function authorizationServer() {
    if (metadata) return metadata;
    const resource = await fetch(RESOURCE_METADATA, { signal: AbortSignal.timeout(15000) });
    const resourceBody = await resource.json().catch(() => ({}));
    const issuer = Array.isArray(resourceBody.authorization_servers) ? resourceBody.authorization_servers[0] : "";
    if (!resource.ok || !issuer) {
      const error = new Error("metadata");
      error.code = "failed";
      throw error;
    }
    const wellKnown = new URL(issuer);
    const discovery = new URL(`/.well-known/oauth-authorization-server${wellKnown.pathname}`, wellKnown.origin);
    const response = await fetch(discovery, { signal: AbortSignal.timeout(15000) });
    const body = await response.json().catch(() => ({}));
    if (!response.ok || !body.authorization_endpoint || !body.token_endpoint) {
      const error = new Error("metadata");
      error.code = "failed";
      throw error;
    }
    metadata = body;
    return body;
  }

  async function registeredClient(server) {
    const redirect = redirectUri();
    const store = readStore();
    if (store.client?.clientId && store.client.redirectUri === redirect && store.client.authMethod) return store.client;
    const response = await fetch(server.registration_endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify({
        client_name: "SunoMaster",
        client_uri: publicBase(),
        redirect_uris: [redirect],
        grant_types: ["authorization_code", "refresh_token"],
        response_types: ["code"],
        token_endpoint_auth_method: "none",
        application_type: "web",
        scope: SCOPES.join(" "),
      }),
      signal: AbortSignal.timeout(15000),
    });
    const body = await response.json().catch(() => ({}));
    if (!response.ok || !body.client_id) {
      const error = new Error(cleanText(body.error, 80) || "register");
      error.code = body.error === "invalid_redirect_uri" ? "redirect" : "failed";
      throw error;
    }
    const client = {
      clientId: String(body.client_id),
      secret: body.client_secret ? seal(key, body.client_secret) : "",
      authMethod: body.token_endpoint_auth_method || (body.client_secret ? "client_secret_post" : "none"),
      redirectUri: redirect,
    };
    const next = readStore();
    next.client = client;
    writeJson(storeFile, next);
    return client;
  }

  async function currentClient(server) {
    if (useMetadataClient()) {
      return { clientId: metadataUrl(), secret: "", authMethod: "none", redirectUri: redirectUri() };
    }
    if (!server.registration_endpoint) {
      const error = new Error("register");
      error.code = "redirect";
      throw error;
    }
    return registeredClient(server);
  }

  function clientAuth(client) {
    if (!client.secret || client.authMethod === "none") return {};
    try {
      return { client_secret: open(key, client.secret) };
    } catch {
      return {};
    }
  }

  async function tokenRequest(server, client, params) {
    const response = await fetch(server.token_endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded", Accept: "application/json" },
      body: new URLSearchParams({
        ...params,
        client_id: client.clientId,
        resource: MCP_URL,
        ...clientAuth(client),
      }),
      signal: AbortSignal.timeout(15000),
    });
    const body = await response.json().catch(() => ({}));
    if (!response.ok || !body.access_token) {
      const error = new Error(body.error === "invalid_grant" ? "Suno 授权过期了，请到账号页重新绑定" : "Suno 授权没有完成，请到账号页重新绑定");
      error.code = body.error === "invalid_grant" ? "expired" : "failed";
      throw error;
    }
    return body;
  }

  function saveBinding(userId, client, tokens, previous) {
    const id = accountKey(userId);
    const identity = identityFrom(tokens);
    const store = readStore();
    const prior = store.bindings[id] || previous || {};
    store.bindings[id] = {
      name: identity.name || prior.name || "",
      email: identity.email || prior.email || "",
      subject: identity.subject || prior.subject || "",
      access: seal(key, tokens.access_token),
      refresh: tokens.refresh_token ? seal(key, tokens.refresh_token) : (prior.refresh || ""),
      expiresAt: Date.now() + Number(tokens.expires_in || 3600) * 1000,
      scope: cleanText(tokens.scope || SCOPES.join(" "), 400),
      connectedAt: prior.connectedAt || new Date().toISOString(),
      checkedAt: new Date().toISOString(),
      live: true,
      clientId: client.clientId,
    };
    writeJson(storeFile, store);
    return store.bindings[id];
  }

  function publicBinding(row) {
    if (!row) return { connected: false, status: "disconnected" };
    const expired = row.live === false;
    return {
      connected: !expired,
      status: expired ? "expired" : "connected",
      name: row.name || "",
      email: row.email || "",
      connectedAt: row.connectedAt || "",
      checkedAt: row.checkedAt || "",
    };
  }

  async function probe(accessToken) {
    const response = await fetch(MCP_URL, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${accessToken}`,
        "Content-Type": "application/json",
        Accept: "application/json, text/event-stream",
        "MCP-Protocol-Version": "2025-06-18",
      },
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: 1,
        method: "initialize",
        params: {
          protocolVersion: "2025-06-18",
          capabilities: {},
          clientInfo: { name: "SunoMaster", version: "1.0" },
        },
      }),
      signal: AbortSignal.timeout(15000),
    });
    if (response.status === 401 || response.status === 403) return false;
    if (!response.ok) {
      const error = new Error("probe");
      error.code = "unreachable";
      throw error;
    }
    return true;
  }

  async function refreshBinding(userId, row) {
    const server = await authorizationServer();
    const client = await currentClient(server);
    let refresh = "";
    try {
      refresh = open(key, row.refresh);
    } catch {
      refresh = "";
    }
    if (!refresh) {
      const error = new Error("refresh");
      error.code = "expired";
      throw error;
    }
    const tokens = await tokenRequest(server, client.clientId === row.clientId ? client : { ...client, clientId: row.clientId || client.clientId }, {
      grant_type: "refresh_token",
      refresh_token: refresh,
    });
    return saveBinding(userId, client, tokens, row);
  }

  async function usableBinding(userId, { live = false } = {}) {
    const id = accountKey(userId);
    const store = readStore();
    const row = store.bindings[id];
    if (!row) return null;
    let current = row;
    if (current.expiresAt < Date.now() + 60 * 1000) current = await refreshBinding(id, current);
    const stale = !current.checkedAt || Date.now() - Date.parse(current.checkedAt) > CHECK_MS;
    if (live || stale) {
      let access = "";
      try {
        access = open(key, current.access);
      } catch {
        access = "";
      }
      let ok = false;
      try {
        ok = access ? await probe(access) : false;
      } catch (error) {
        if (error.code !== "unreachable") throw error;
        stampCheck(id);
        throw error;
      }
      if (!ok) {
        current = await refreshBinding(id, current);
        const retried = open(key, current.access);
        try {
          if (!await probe(retried)) {
            const error = new Error("probe");
            error.code = "expired";
            throw error;
          }
        } catch (error) {
          if (error.code === "unreachable") stampCheck(id);
          throw error;
        }
      }
      const next = readStore();
      if (next.bindings[id]) {
        next.bindings[id].checkedAt = new Date().toISOString();
        next.bindings[id].live = true;
        writeJson(storeFile, next);
        current = next.bindings[id];
      }
    }
    return current;
  }

  function stampCheck(userId) {
    const id = accountKey(userId);
    const store = readStore();
    if (!store.bindings[id]) return;
    store.bindings[id].checkedAt = new Date().toISOString();
    writeJson(storeFile, store);
  }

  function markExpired(userId) {
    const id = accountKey(userId);
    const store = readStore();
    if (!store.bindings[id]) return;
    store.bindings[id].live = false;
    store.bindings[id].checkedAt = new Date().toISOString();
    writeJson(storeFile, store);
  }

  async function start(req, res) {
    const user = sessionUser(req);
    if (!user || !ACCOUNT_ID.test(String(user.id || ""))) return redirectAccount(res, "suno_error=login");
    const limit = `start:${user.id}`;
    if (blocked(limit)) return redirectAccount(res, "suno_error=rate");
    try {
      const server = await authorizationServer();
      const client = await currentClient(server);
      const states = readJson(stateFile, {});
      const now = Date.now();
      for (const [name, item] of Object.entries(states)) {
        if (!item || item.exp < now) delete states[name];
      }
      const state = crypto.randomBytes(16).toString("hex");
      const { verifier, challenge } = pkce();
      states[state] = { userId: user.id, verifier, clientId: client.clientId, exp: now + STATE_MS };
      writeJson(stateFile, states);
      const query = new URLSearchParams({
        client_id: client.clientId,
        redirect_uri: redirectUri(),
        response_type: "code",
        scope: SCOPES.join(" "),
        state,
        code_challenge: challenge,
        code_challenge_method: "S256",
        resource: MCP_URL,
      });
      res.redirect(302, `${server.authorization_endpoint}?${query}`);
    } catch (error) {
      failAttempt(limit);
      const code = error.code === "redirect" ? "redirect" : "failed";
      redirectAccount(res, `suno_error=${code}`);
    }
  }

  async function callback(req, res) {
    const user = sessionUser(req);
    if (!user || !ACCOUNT_ID.test(String(user.id || ""))) return redirectAccount(res, "suno_error=login");
    if (req.query.error) return redirectAccount(res, "suno_error=denied");
    const state = String(req.query.state || "");
    const code = String(req.query.code || "");
    if (!/^[a-f0-9]{32}$/.test(state) || !code || code.length > 2048) return redirectAccount(res, "suno_error=failed");
    const states = readJson(stateFile, {});
    const saved = states[state];
    delete states[state];
    writeJson(stateFile, states);
    if (!saved || saved.userId !== user.id || saved.exp < Date.now()) return redirectAccount(res, "suno_error=state");
    try {
      const server = await authorizationServer();
      const client = await currentClient(server);
      const tokens = await tokenRequest(server, client.clientId === saved.clientId ? client : { ...client, clientId: saved.clientId }, {
        grant_type: "authorization_code",
        code,
        redirect_uri: redirectUri(),
        code_verifier: saved.verifier,
      });
      const row = saveBinding(user.id, client, tokens);
      let access = "";
      try {
        access = open(key, row.access);
      } catch {
        access = "";
      }
      if (access) {
        try {
          const ok = await probe(access);
          if (!ok) {
            const store = readStore();
            delete store.bindings[user.id];
            writeJson(storeFile, store);
            return redirectAccount(res, "suno_error=failed");
          }
        } catch (error) {
          if (error.code !== "unreachable") throw error;
        }
      }
      redirectAccount(res, "suno=connected");
    } catch {
      redirectAccount(res, "suno_error=failed");
    }
  }

  async function status(req, res) {
    res.setHeader("Cache-Control", "no-store");
    if (!req.account || !ACCOUNT_ID.test(String(req.account.id || ""))) return res.json({ connected: false, status: "login" });
    const live = req.query.live === "1";
    try {
      const row = await usableBinding(req.account.id, { live });
      res.json(publicBinding(row));
    } catch (error) {
      if (error.code === "expired") markExpired(req.account.id);
      const store = readStore();
      const row = store.bindings[accountKey(req.account.id)];
      if (error.code === "unreachable" && row && row.live !== false) {
        return res.json({ ...publicBinding(row), status: "unknown" });
      }
      if (row) return res.json({ ...publicBinding({ ...row, live: false }), status: "expired" });
      res.json({ connected: false, status: "disconnected" });
    }
  }

  async function revoke(server, client, token, hint) {
    if (!server.revocation_endpoint || !token) return;
    await fetch(server.revocation_endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded", Accept: "application/json" },
      body: new URLSearchParams({
        token,
        token_type_hint: hint,
        client_id: client.clientId,
        ...clientAuth(client),
      }),
      signal: AbortSignal.timeout(15000),
    }).catch(() => {});
  }

  async function unbind(req, res) {
    if (!req.account || !ACCOUNT_ID.test(String(req.account.id || ""))) return res.status(401).json({ error: "请先登录本站账号" });
    const limit = `unbind:${req.account.id}`;
    if (blocked(limit)) return res.status(429).json({ error: "试得太频繁，请稍后再来" });
    const id = accountKey(req.account.id);
    const store = readStore();
    const row = store.bindings[id];
    delete store.bindings[id];
    writeJson(storeFile, store);
    if (row) {
      try {
        const server = await authorizationServer();
        const client = await currentClient(server);
        const boundClient = row.clientId ? { ...client, clientId: row.clientId } : client;
        try {
          await revoke(server, boundClient, open(key, row.refresh), "refresh_token");
        } catch { /* 刷新令牌解不开时仍继续撤销访问令牌 */ }
        try {
          await revoke(server, boundClient, open(key, row.access), "access_token");
        } catch { /* 访问令牌解不开不影响本地解除 */ }
      } catch { /* 本地绑定已经去掉，远端撤销失败不影响解除 */ }
    }
    res.json({ connected: false, status: "disconnected" });
  }

  async function accessTokenFor(userId) {
    const row = await usableBinding(userId, { live: false });
    if (!row || row.live === false) return "";
    try {
      return open(key, row.access);
    } catch {
      return "";
    }
  }

  function parseMcpBody(text, contentType) {
    const raw = String(text || "").trim();
    if (!raw) return {};
    const streamed = (contentType || "").includes("text/event-stream") || raw.startsWith("data:") || raw.includes("\ndata:");
    if (!streamed) {
      try { return JSON.parse(raw); } catch { return {}; }
    }
    const chunks = raw.split(/\r?\n/).filter((line) => line.startsWith("data:")).map((line) => line.slice(5).trim()).filter(Boolean);
    const last = chunks[chunks.length - 1] || "";
    try { return JSON.parse(last); } catch { return {}; }
  }

  function toolPayload(message) {
    if (!message || typeof message !== "object") return {};
    if (message.error) {
      const error = new Error(cleanText(message.error.message, 240) || "Suno 没有完成这次调用");
      error.status = 502;
      throw error;
    }
    const result = message.result && typeof message.result === "object" ? message.result : message;
    if (result.isError) {
      const text = (Array.isArray(result.content) ? result.content : []).map((part) => part?.text || "").join(" ").trim();
      const error = new Error(cleanText(text, 240) || "Suno 拒绝了这次调用");
      error.status = 502;
      throw error;
    }
    if (result.structuredContent && typeof result.structuredContent === "object") return result.structuredContent;
    const texts = (Array.isArray(result.content) ? result.content : []).filter((part) => part?.type === "text" && part.text).map((part) => part.text);
    for (const text of texts) {
      try { return JSON.parse(text); } catch { /* 后面可能是说明文字 */ }
    }
    return result;
  }

  async function mcpRequest(access, sessionId, body, timeoutMs) {
    const headers = {
      Authorization: `Bearer ${access}`,
      "Content-Type": "application/json",
      Accept: "application/json, text/event-stream",
      "MCP-Protocol-Version": "2025-06-18",
    };
    if (sessionId) headers["Mcp-Session-Id"] = sessionId;
    let response;
    try {
      response = await fetch(MCP_URL, {
        method: "POST",
        headers,
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(timeoutMs),
      });
    } catch (error) {
      const wrapped = new Error(error?.name === "TimeoutError" ? "Suno 超时了" : "Suno 这会儿连不上");
      wrapped.status = 502;
      wrapped.code = "unreachable";
      throw wrapped;
    }
    const session = response.headers.get("mcp-session-id") || sessionId || "";
    const message = parseMcpBody(await response.text(), response.headers.get("content-type") || "");
    if (response.status === 401 || response.status === 403) {
      const error = new Error("Suno 授权过期了，请到账号页重新绑定");
      error.status = 401;
      error.code = "expired";
      throw error;
    }
    if (!response.ok && response.status !== 202) {
      const error = new Error(cleanText(message?.error?.message, 240) || "Suno 没有接住这次调用");
      error.status = 502;
      throw error;
    }
    return { session, message };
  }

  let rpcId = 10;

  async function withTools(userId, fn) {
    const access = await accessTokenFor(userId);
    if (!access) {
      const error = new Error("还没有绑定 Suno。到账号页绑定后，demo 和短片会用这个账号的额度。");
      error.status = 401;
      throw error;
    }
    const opened = await mcpRequest(access, "", {
      jsonrpc: "2.0",
      id: 1,
      method: "initialize",
      params: {
        protocolVersion: "2025-06-18",
        capabilities: {},
        clientInfo: { name: "SunoMaster", version: "1.0" },
      },
    }, 20000);
    await mcpRequest(access, opened.session, { jsonrpc: "2.0", method: "notifications/initialized" }, 15000).catch(() => {});
    async function call(name, args, timeoutMs = 60000) {
      rpcId += 1;
      const { message } = await mcpRequest(access, opened.session, {
        jsonrpc: "2.0",
        id: rpcId,
        method: "tools/call",
        params: { name, arguments: args || {} },
      }, timeoutMs);
      return toolPayload(message);
    }
    async function list() {
      rpcId += 1;
      const { message } = await mcpRequest(access, opened.session, {
        jsonrpc: "2.0",
        id: rpcId,
        method: "tools/list",
        params: {},
      }, 20000);
      const payload = toolPayload(message);
      return Array.isArray(payload?.tools) ? payload.tools : [];
    }
    return fn({ call, list });
  }

  return { start, callback, status, unbind, clientMetadata, accessTokenFor, withTools };
}
