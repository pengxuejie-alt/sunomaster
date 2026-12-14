import crypto from "crypto";
import { appendPdfs, songListPdf } from "./song-list-pdf.js";

const LIST_FILE = "授权作品及授权权利清单.pdf";

function env(name) {
  return String(process.env[name] || "").trim();
}

function appSecret() {
  return env("ESIGN_APP_SECRET") || env("ESIGN_APIKEY");
}

export function esignConfigured() {
  return Boolean(env("ESIGN_APP_ID") && appSecret() && env("ESIGN_TEMPLATE_ID"));
}

function host() {
  return (env("ESIGN_HOST") || "https://openapi.esign.cn").replace(/\/+$/, "");
}

function fail(message, status = 502) {
  const error = new Error(message);
  error.status = status;
  return error;
}

function contentMd5(body) {
  if (!body) return "";
  return crypto.createHash("md5").update(body).digest("base64");
}

function sign(method, pathname, body, contentType) {
  const md5 = contentMd5(body);
  const accept = "*/*";
  const stringToSign = `${method}\n${accept}\n${md5}\n${contentType}\n\n${pathname}`;
  const signature = crypto.createHmac("sha256", appSecret()).update(stringToSign).digest("base64");
  return { md5, signature };
}

function withOrg(pathname) {
  const id = env("ESIGN_ORG_ID");
  if (!/^\/v3\/sign-(?:flow|templates)\b/.test(pathname)) return pathname;
  if (!id) throw fail("e签宝还缺广州泓鉴的企业账号编号。", 503);
  const split = pathname.indexOf("?");
  const path = split < 0 ? pathname : pathname.slice(0, split);
  const params = new URLSearchParams(split < 0 ? "" : pathname.slice(split + 1));
  if (!params.get("orgId")) params.set("orgId", id);
  const query = [...params.entries()]
    .sort(([left], [right]) => left.localeCompare(right))
    .map(([key, value]) => `${encodeURIComponent(key)}=${encodeURIComponent(value)}`)
    .join("&");
  return `${path}?${query}`;
}

async function esignRequest(method, pathname, body) {
  if (!esignConfigured()) throw fail("泓声无限的 e签宝还没配上。需要 AppId、密钥，以及已有的模板编号。", 503);
  pathname = withOrg(pathname);
  const payload = body === undefined ? "" : JSON.stringify(body);
  const contentType = payload ? "application/json; charset=UTF-8" : "";
  const { md5, signature } = sign(method, pathname, payload, contentType);
  const headers = {
    "X-Tsign-Open-App-Id": env("ESIGN_APP_ID"),
    "X-Tsign-Open-Auth-Mode": "Signature",
    "X-Tsign-Open-Ca-Timestamp": String(Date.now()),
    "X-Tsign-Open-Ca-Signature": signature,
    Accept: "*/*",
    "Content-MD5": md5,
  };
  if (contentType) headers["Content-Type"] = contentType;
  let response;
  try {
    response = await fetch(host() + pathname, {
      method,
      headers,
      body: payload || undefined,
      signal: AbortSignal.timeout(30000),
    });
  } catch (error) {
    throw fail(error?.name === "TimeoutError" ? "e签宝超时了" : "e签宝连不上");
  }
  const json = await response.json().catch(() => ({}));
  if (!response.ok || Number(json.code) !== 0) {
    throw fail(json.message || `e签宝没有完成（${response.status}）`);
  }
  return json.data || {};
}

function partyKind(participant) {
  const type = String(participant?.participantType ?? participant?.participantFlag ?? "").toLowerCase();
  if (type === "1" || type === "org" || type === "enterprise") return "org";
  if (type === "2" || type === "psn" || type === "person") return "person";
  if (participant?.orgParticipant) return "org";
  if (participant?.psnParticipant) return "person";
  return "";
}

async function uploadPdf(fileName, bytes) {
  const md5 = contentMd5(bytes);
  const created = await esignRequest("POST", "/v3/files/file-upload-url", {
    contentMd5: md5,
    contentType: "application/octet-stream",
    fileName,
    fileSize: bytes.length,
    convertToPDF: false,
  });
  const fileId = String(created.fileId || "");
  const uploadUrl = String(created.fileUploadUrl || "");
  if (!fileId || !/^https:\/\//.test(uploadUrl)) throw fail("e签宝没有给出清单的上传地址");
  let response;
  try {
    response = await fetch(uploadUrl, {
      method: "PUT",
      headers: {
        "Content-MD5": md5,
        "Content-Type": "application/octet-stream",
      },
      body: bytes,
      signal: AbortSignal.timeout(30000),
    });
  } catch (error) {
    throw fail(error?.name === "TimeoutError" ? "清单上传超时了" : "清单没有传到 e签宝");
  }
  const text = await response.text();
  let errCode = 0;
  if (text) {
    try {
      const json = JSON.parse(text);
      errCode = Number(json.errCode ?? json.code ?? 0);
    } catch {
      errCode = response.ok ? 0 : 1;
    }
  }
  if (!response.ok || errCode) throw fail("e签宝没有收下这份清单");
  for (let attempt = 0; attempt < 10; attempt += 1) {
    const info = await esignRequest("GET", `/v3/files/${encodeURIComponent(fileId)}`);
    const status = Number(info.fileStatus);
    if (status === 2 || status === 5) return fileId;
    if (status === 3 || status === 9) throw fail("e签宝没有收下这份清单");
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  throw fail("清单还在上传，稍后再发起");
}

async function downloadPdf(url) {
  if (!/^https:\/\//.test(String(url || ""))) return null;
  const response = await fetch(url, { signal: AbortSignal.timeout(30000) });
  if (!response.ok) return null;
  return Buffer.from(await response.arrayBuffer());
}

function phoneOf(mobile) {
  const phone = String(mobile || "").trim();
  if (!/^1\d{10}$/.test(phone)) throw fail("请填写授权人本人的手机号", 400);
  return phone;
}

export async function readMusicianIdentity(mobile) {
  const phone = phoneOf(mobile);
  try {
    const data = await esignRequest("GET", `/v3/persons/identity-info?psnAccount=${encodeURIComponent(phone)}`);
    const info = data.psnInfo || {};
    const name = String(info.psnName || "").trim();
    const idNo = String(info.psnIDCardNum || "").trim();
    const psnId = String(data.psnId || "");
    const ready = Number(data.realnameStatus) === 1 && Boolean(psnId);
    return { ready, phone, psnId, name, idNo };
  } catch (error) {
    if (error.status === 503) throw error;
    return { ready: false, phone, psnId: "", name: "", idNo: "" };
  }
}

export async function musicianAuthQr(mobile) {
  const phone = phoneOf(mobile);
  const data = await esignRequest("POST", "/v3/psn-auth-url", {
    psnAuthConfig: { psnAccount: phone },
    clientType: "ALL",
  });
  const url = String(data.authUrl || data.authShortUrl || "");
  if (!/^https:\/\//.test(url)) throw fail("e签宝没有给出实名页面");
  return { pageUrl: url };
}

function songRows(songs) {
  return Array.isArray(songs) && songs.length
    ? songs
    : [{ name: "未命名作品", lyricist: "", composer: "", lyricsRight: "", tuneRight: "", performerRight: "", tapeRight: "" }];
}

function fillControls(participants, values) {
  const wanted = new Map([
    ["音乐人姓名", values.name],
    ["证件号码", values.idNo],
    ["手机号", values.phone],
  ]);
  const components = [];
  for (const participant of participants) {
    for (const item of participant.components || []) {
      const value = wanted.get(item.componentName);
      if (!value || !item.componentId || !item.fileId) continue;
      components.push({
        fileId: item.fileId,
        componentId: item.componentId,
        componentValue: value,
      });
    }
  }
  return components;
}

async function signerPage(signFlowId, psnId) {
  const operator = { psnId };
  const attempts = [
    [`/v3/sign-flow/${encodeURIComponent(signFlowId)}/sign-url`, { clientType: "ALL", needLogin: false, urlType: 2, operator }, "sign"],
    [`/v3/sign-flow/${encodeURIComponent(signFlowId)}/draft-url`, { clientType: "ALL", needLogin: false, urlType: 2, operator }, "fill"],
  ];
  let reason = "";
  for (const [pathname, body, mode] of attempts) {
    try {
      const page = await esignRequest("POST", pathname, body);
      const url = String(page.url || page.draftUrl || page.shortUrl || page.draftShortUrl || "");
      if (/^https:\/\//.test(url)) return { url, mode };
    } catch (error) {
      reason = error.message || reason;
    }
  }
  throw fail(reason || "e签宝没有给出签署页");
}

export async function startMusicianSign({ songs, mobile, name, idNo, psnId }) {
  const phone = phoneOf(mobile);
  const signerName = String(name || "").trim();
  const signerId = String(idNo || "").trim();
  const signerPsnId = String(psnId || "").trim();
  if (!signerPsnId) throw fail("还没有读到授权人的实名账号", 400);
  const rows = songRows(songs);
  const titleName = rows.length > 1 ? `${rows[0].name}等${rows.length}首` : rows[0].name;
  const templateId = env("ESIGN_TEMPLATE_ID");
  let listPdf;
  try {
    listPdf = await songListPdf(rows);
  } catch (error) {
    throw fail(error.message || "清单没有排出来");
  }
  const [detail, listFileId] = await Promise.all([
    esignRequest("GET", `/v3/sign-templates/detail?queryComponents=true&signTemplateId=${encodeURIComponent(templateId)}`),
    uploadPdf(LIST_FILE, listPdf),
  ]);
  const participants = Array.isArray(detail.participants) ? detail.participants : [];
  const person = participants.find((item) => partyKind(item) === "person");
  if (!person?.participantId) throw fail("这份模板里没有授权人。签署方只保留授权人。", 400);
  const base = {
    signTemplateId: templateId,
    signFlowConfig: {
      signFlowTitle: `音乐作品授权书-${titleName}`.slice(0, 50),
      autoFinish: true,
      autoStart: true,
      noticeConfig: { noticeTypes: "" },
      signConfig: {
        availableSignClientTypes: "1",
        autoFillAndSubmit: true,
        editComponentValue: true,
      },
    },
    participants: [
      {
        participantId: person.participantId,
        psnParticipant: { psnId: signerPsnId },
      },
    ],
    addAttachments: [{ fileId: listFileId, fileName: LIST_FILE }],
  };
  const filled = fillControls(participants, { name: signerName, idNo: signerId, phone });
  const phoneOnly = filled.filter((item) => {
    const owner = participants.flatMap((party) => party.components || []).find((comp) => comp.componentId === item.componentId);
    return owner?.componentName === "手机号";
  });
  let created;
  const bodies = filled.length ? [filled, phoneOnly, []] : [[]];
  let reason = "";
  for (const components of bodies) {
    try {
      created = await esignRequest("POST", "/v3/sign-flow/create-by-sign-template", {
        ...base,
        ...(components.length ? { components } : {}),
      });
      break;
    } catch (error) {
      reason = error.message || reason;
      created = null;
    }
  }
  if (!created) throw fail(reason || "e签宝没有发起授权书");
  const signFlowId = String(created.signFlowId || "");
  if (!signFlowId) throw fail("e签宝没有返回签署流程");
  const page = await signerPage(signFlowId, signerPsnId);
  return { signFlowId, pageUrl: page.url, pageMode: page.mode, signerName };
}

async function syncFlow(id) {
  const state = await esignRequest("GET", `/v3/sign-flow/${encodeURIComponent(id)}/status`);
  const status = state.signFlowStatus == null || state.signFlowStatus === "" ? null : Number(state.signFlowStatus);
  if (status == null && Number(state.draftStatus) === 1) {
    return { status: "signing", message: "请核对姓名和证件号。按实名显示，提交后再签署。", pdf: null };
  }
  const detail = status === 2 || [3, 4, 5, 7].includes(status)
    ? await esignRequest("GET", `/v3/sign-flow/${encodeURIComponent(id)}/detail`)
    : {};
  if (status === 2) {
    let pdf = null;
    try {
      const files = await esignRequest("GET", `/v3/sign-flow/${encodeURIComponent(id)}/file-download-url`);
      const signed = Array.isArray(files.files) ? files.files : [];
      const attachments = Array.isArray(files.attachments) ? files.attachments : [];
      const parts = [];
      for (const item of [...signed, ...attachments]) {
        const downloaded = await downloadPdf(item?.downloadUrl);
        if (downloaded) parts.push(downloaded);
      }
      pdf = await appendPdfs(parts);
    } catch {
      pdf = null;
    }
    return { status: "done", message: "音乐人已和泓声无限签完", pdf };
  }
  if ([3, 4, 5, 7].includes(status)) {
    return { status: "failed", message: detail.signFlowDescription || "这份签署没有完成", pdf: null };
  }
  return { status: "signing", message: "还在 e签宝 里签", pdf: null };
}

let companyAdminName = "";

async function companyAdmin() {
  if (companyAdminName) return companyAdminName;
  const detail = await esignRequest("GET", `/v3/sign-templates/detail?signTemplateId=${encodeURIComponent(env("ESIGN_TEMPLATE_ID"))}`);
  const org = (Array.isArray(detail.participants) ? detail.participants : []).find((item) => partyKind(item) === "org");
  companyAdminName = String(org?.orgParticipant?.transactor?.transactorName || "");
  return companyAdminName;
}

export async function signedFileUrl(signFlowId) {
  const id = String(signFlowId || "").trim();
  if (!id) throw fail("缺少签署流程", 400);
  const files = await esignRequest("GET", `/v3/sign-flow/${encodeURIComponent(id)}/file-download-url`);
  const signed = Array.isArray(files.files) ? files.files : [];
  const attachments = Array.isArray(files.attachments) ? files.attachments : [];
  const url = String([...signed, ...attachments].find((item) => item?.downloadUrl)?.downloadUrl || "").trim();
  if (!url) throw fail("这份已签协议暂时打不开");
  return url;
}

export async function syncSign(signFlowId) {
  const id = String(signFlowId || "").trim();
  if (!id) throw fail("缺少签署流程", 400);
  try {
    const task = await esignRequest("POST", "/v3/sign-flow/scan-sign/detail", { scanSignTaskId: id });
    if (Number(task.taskStatus) === 1 || Number(task.taskStatus) === 2) {
      const signers = Array.isArray(task.signers) ? task.signers : [];
      const admin = await companyAdmin();
      if (admin && signers.some((item) => item.signerName === admin)) {
        return { status: "failed", message: "这次进来的是企业管理员，不是授权人。请重新生成二维码，用授权人自己的支付宝或微信扫。", pdf: null };
      }
      if (Number(task.taskStatus) === 2) {
        return { status: "failed", message: "这份二维码已经关闭。请重新生成，用授权人自己的手机扫。", pdf: null };
      }
      const joined = signers.map((item) => item.signFlowId).filter(Boolean);
      if (!joined.length) return { status: "signing", message: "请授权人用自己的手机扫码，在 e签宝 完成实名和签署。", pdf: null };
      return syncFlow(joined.at(-1));
    }
  } catch {
    return syncFlow(id);
  }
  return syncFlow(id);
}
