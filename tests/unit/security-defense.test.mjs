import assert from "node:assert/strict";
import fs from "node:fs";
import http from "node:http";
import { createRequire } from "node:module";
import os from "node:os";
import path from "node:path";
import { after, before, describe, it } from "node:test";

const require = createRequire(import.meta.url);

const security = require("../../api/_lib/security.js");
const httpLib = require("../../api/_lib/http.js");
const validation = require("../../api/_lib/validation.js");
const { resetStore } = require("../../api/_lib/store.js");
const lettersClient = require("../../scripts/letters-client.js");
const memberPage = require("../../scripts/member-page.js");
const { createAppServer } = await import("../../scripts/dev-server.mjs");

function sendRawHttpRequest(port, method, rawPath, headers = {}, body = "") {
  return new Promise((resolve, reject) => {
    const req = http.request(
      {
        host: "127.0.0.1",
        port,
        method,
        path: rawPath,
        headers
      },
      (res) => {
        const chunks = [];
        res.on("data", (chunk) => chunks.push(chunk));
        res.on("end", () => {
          resolve({
            status: res.statusCode,
            headers: res.headers,
            body: Buffer.concat(chunks).toString("utf8")
          });
        });
      }
    );
    req.on("error", reject);
    if (body) {
      req.write(body);
    }
    req.end();
  });
}

describe("1. Backend security helpers (api/_lib/security.js)", () => {
  it("verifySameOriginRequest enforces Sec-Fetch-Site, Origin, Referer, Host/X-Forwarded-Host, and ATELIER_ALLOWED_ORIGINS", (t) => {
    const prevAllowedOrigins = process.env.ATELIER_ALLOWED_ORIGINS;
    t.after(() => {
      if (prevAllowedOrigins === undefined) {
        delete process.env.ATELIER_ALLOWED_ORIGINS;
      } else {
        process.env.ATELIER_ALLOWED_ORIGINS = prevAllowedOrigins;
      }
    });
    delete process.env.ATELIER_ALLOWED_ORIGINS;

    // Sec-Fetch-Site: cross-site rejected even when Origin matches Host
    for (const val of ["cross-site", "Cross-Site"]) {
      const res = security.verifySameOriginRequest({
        method: "GET",
        headers: {
          host: "atelier.example",
          origin: "https://atelier.example",
          "sec-fetch-site": val
        }
      });
      assert.equal(res.ok, false);
      assert.equal(res.status, 403);
      assert.equal(res.code, "FORBIDDEN_ORIGIN");
    }

    // Cross-origin Origin rejected
    const evilOrigin = security.verifySameOriginRequest({
      method: "POST",
      headers: {
        host: "atelier.example",
        origin: "https://evil.example"
      }
    });
    assert.equal(evilOrigin.ok, false);
    assert.equal(evilOrigin.status, 403);
    assert.equal(evilOrigin.code, "FORBIDDEN_ORIGIN");

    // Origin: null rejected
    for (const nullOrigin of ["null", "NULL"]) {
      const nullRes = security.verifySameOriginRequest({
        method: "POST",
        headers: {
          host: "atelier.example",
          origin: nullOrigin
        }
      });
      assert.equal(nullRes.ok, false);
      assert.equal(nullRes.status, 403);
      assert.equal(nullRes.code, "FORBIDDEN_ORIGIN");
    }

    // Malformed / non-HTTP(S) Origin rejected
    for (const badOrigin of ["not-a-valid-url", "://missing-scheme", "ftp://atelier.example", "file://"]) {
      const badRes = security.verifySameOriginRequest({
        method: "POST",
        headers: {
          host: "atelier.example",
          origin: badOrigin
        }
      });
      assert.equal(badRes.ok, false);
      assert.equal(badRes.status, 403);
      assert.equal(badRes.code, "FORBIDDEN_ORIGIN");
    }

    // Cross-origin mutating Referer rejected when Origin is absent
    for (const method of ["POST", "DELETE", "PUT", "PATCH"]) {
      const crossRef = security.verifySameOriginRequest({
        method,
        headers: {
          host: "atelier.example",
          referer: "https://evil.example/attack.html"
        }
      });
      assert.equal(crossRef.ok, false, `Expected 403 on ${method} cross-origin Referer`);
      assert.equal(crossRef.status, 403);
      assert.equal(crossRef.code, "FORBIDDEN_ORIGIN");
    }

    // Malformed / non-http Referer on mutating request rejected
    for (const badRef of ["not-a-url", "javascript:alert(1)"]) {
      const badRefRes = security.verifySameOriginRequest({
        method: "POST",
        headers: {
          host: "atelier.example",
          referer: badRef
        }
      });
      assert.equal(badRefRes.ok, false);
      assert.equal(badRefRes.status, 403);
      assert.equal(badRefRes.code, "FORBIDDEN_ORIGIN");
    }

    // Same-host Origin allowed (Host and X-Forwarded-Host)
    assert.deepEqual(
      security.verifySameOriginRequest({
        method: "POST",
        headers: {
          host: "127.0.0.1:3000",
          origin: "http://127.0.0.1:3000",
          "sec-fetch-site": "same-origin"
        }
      }),
      { ok: true }
    );

    assert.deepEqual(
      security.verifySameOriginRequest({
        method: "POST",
        headers: {
          host: "internal.vercel.local",
          "x-forwarded-host": "atelier-ive.example, proxy.internal",
          origin: "https://atelier-ive.example"
        }
      }),
      { ok: true }
    );

    // Same-host Referer allowed when Origin is absent
    assert.deepEqual(
      security.verifySameOriginRequest({
        method: "POST",
        headers: {
          "x-forwarded-host": "atelier-ive.example",
          referer: "https://atelier-ive.example/members/yujin"
        }
      }),
      { ok: true }
    );

    // Allowlisted ATELIER_ALLOWED_ORIGINS allowed
    process.env.ATELIER_ALLOWED_ORIGINS = "https://preview.example, https://staging.example/";
    assert.deepEqual(
      security.verifySameOriginRequest({
        method: "POST",
        headers: {
          host: "prod.example",
          origin: "https://preview.example"
        }
      }),
      { ok: true }
    );
    assert.deepEqual(
      security.verifySameOriginRequest({
        method: "DELETE",
        headers: {
          host: "prod.example",
          referer: "https://preview.example/members/gaeul"
        }
      }),
      { ok: true }
    );

    // Requests without Origin, Referer, or cross-site header are allowed
    assert.deepEqual(
      security.verifySameOriginRequest({
        method: "GET",
        headers: { host: "127.0.0.1:3000" }
      }),
      { ok: true }
    );
    assert.deepEqual(
      security.verifySameOriginRequest({
        method: "POST",
        headers: { host: "127.0.0.1:3000" }
      }),
      { ok: true }
    );
  });

  it("requireJsonContentType accepts application/json variants and rejects text/plain or missing", () => {
    assert.deepEqual(
      security.requireJsonContentType({ headers: { "content-type": "application/json" } }),
      { ok: true }
    );
    assert.deepEqual(
      security.requireJsonContentType({ headers: { "Content-Type": "application/json; charset=utf-8" } }),
      { ok: true }
    );
    assert.deepEqual(
      security.requireJsonContentType({ headers: { "content-type": "Application/JSON; Charset=UTF-8" } }),
      { ok: true }
    );

    for (const headers of [
      {},
      { "content-type": "" },
      { "content-type": "text/plain" },
      { "content-type": "text/plain; charset=utf-8" },
      { "content-type": "application/x-www-form-urlencoded" }
    ]) {
      const res = security.requireJsonContentType({ headers });
      assert.equal(res.ok, false);
      assert.equal(res.status, 415);
      assert.equal(res.code, "UNSUPPORTED_MEDIA_TYPE");
    }
  });

  it("isValidLetterId validates safe IDs and rejects traversal or invalid characters", () => {
    assert.equal(security.isValidLetterId("seed-1"), true);
    assert.equal(security.isValidLetterId("ltr_123-abc"), true);
    assert.equal(security.isValidLetterId("A"), true);
    assert.equal(security.isValidLetterId("a".repeat(80)), true);

    for (const badId of [
      "../foo",
      "a/b",
      "..",
      "",
      "a".repeat(81),
      "ltr$bad",
      "seed 1",
      null,
      undefined,
      123
    ]) {
      assert.equal(security.isValidLetterId(badId), false, `Expected false for id=${String(badId)}`);
    }
  });

  it("verifyClientHeader allows absent/empty or atelier-ive-web and rejects spoofed values", () => {
    assert.deepEqual(security.verifyClientHeader({ headers: {} }), { ok: true });
    assert.deepEqual(security.verifyClientHeader({ headers: { "x-atelier-client": "" } }), { ok: true });
    assert.deepEqual(security.verifyClientHeader({ headers: { "x-atelier-client": "   " } }), { ok: true });
    assert.deepEqual(
      security.verifyClientHeader({ headers: { "x-atelier-client": "atelier-ive-web" } }),
      { ok: true }
    );

    for (const spoofed of ["python-urllib", "curl/8.0.1", "evil-bot", "atelier-ive-mobile"]) {
      const res = security.verifyClientHeader({ headers: { "x-atelier-client": spoofed } });
      assert.equal(res.ok, false);
      assert.equal(res.status, 400);
      assert.equal(res.code, "INVALID_CLIENT");
    }
  });

  it("isUrlTooLong enforces 2048-character boundary", () => {
    assert.equal(security.isUrlTooLong(null), false);
    assert.equal(security.isUrlTooLong({ url: "" }), false);
    assert.equal(security.isUrlTooLong({ url: "/api/letters" }), false);
    assert.equal(security.isUrlTooLong({ url: "/" + "a".repeat(2047) }), false); // 2048
    assert.equal(security.isUrlTooLong({ url: "/" + "a".repeat(2048) }), true); // 2049
  });
});

describe("2. Client IP extraction (api/_lib/http.js getClientIp)", () => {
  it("prioritizes rightmost x-vercel-forwarded-for over spoofed x-forwarded-for, then cf-connecting-ip, x-real-ip, x-forwarded-for", () => {
    // x-vercel-forwarded-for rightmost non-empty entry wins over spoofed x-forwarded-for & cf-connecting-ip
    assert.equal(
      httpLib.getClientIp({
        headers: {
          "x-forwarded-for": "198.51.100.99",
          "cf-connecting-ip": "198.51.100.77",
          "x-real-ip": "198.51.100.66",
          "x-vercel-forwarded-for": "192.0.2.10, 203.0.113.42, "
        }
      }),
      "203.0.113.42"
    );

    // Single x-vercel-forwarded-for overrides spoofed x-forwarded-for
    assert.equal(
      httpLib.getClientIp({
        headers: {
          "x-forwarded-for": "1.2.3.4",
          "x-vercel-forwarded-for": "203.0.113.88"
        }
      }),
      "203.0.113.88"
    );

    // cf-connecting-ip overrides x-forwarded-for and x-real-ip
    assert.equal(
      httpLib.getClientIp({
        headers: {
          "x-forwarded-for": "1.2.3.4, 5.6.7.8",
          "x-real-ip": "198.51.100.5",
          "cf-connecting-ip": "203.0.113.7"
        }
      }),
      "203.0.113.7"
    );

    // x-real-ip overrides x-forwarded-for
    assert.equal(
      httpLib.getClientIp({
        headers: {
          "x-forwarded-for": "1.2.3.4",
          "x-real-ip": "198.51.100.12"
        }
      }),
      "198.51.100.12"
    );

    // x-forwarded-for first non-empty entry works when trusted proxy headers are absent
    assert.equal(
      httpLib.getClientIp({
        headers: {
          "x-forwarded-for": "203.0.113.5, 10.0.0.1"
        }
      }),
      "203.0.113.5"
    );

    // Socket fallback & unknown fallback
    assert.equal(
      httpLib.getClientIp({ headers: {}, socket: { remoteAddress: "127.0.0.1" } }),
      "127.0.0.1"
    );
    assert.equal(httpLib.getClientIp({ headers: {} }), "unknown");
  });
});

describe("3. Backend validation & sanitization (api/_lib/validation.js)", () => {
  it("sanitizeText strips zero-width and BiDi override characters", () => {
    const dirty = "\uFEFF安俞\u200B真\u202E隊長\u200D\u2066加油\u2069！";
    assert.equal(validation.sanitizeText(dirty), "安俞真隊長加油！");

    const multilineDirty = "第一行\u200B\r\n\r\n\r\n\u202E第二行\uFEFF";
    assert.equal(
      validation.sanitizeText(multilineDirty, { allowNewlines: true }),
      "第一行\n\n第二行"
    );
  });

  it("validateLetterInput blocks XSS vectors, link floods, and string/non-string honeypots with 400 SPAM_DETECTED", () => {
    const spamPayloads = [
      { to: "OT6", author: "Tester", body: "<script>alert(1)</script> 五週年快樂", website: "" },
      { to: "OT6", author: "Tester", body: "<scr\u200Bipt>alert(1)</script> 五週年", website: "" },
      { to: "yujin", author: "<script>x</script>", body: "五週年快樂，永遠支持 IVE！", website: "" },
      { to: "OT6", author: "Tester", body: "點擊 javascript:alert(1) 查看驚喜", website: "" },
      { to: "OT6", author: "Tester", body: "開啟 data:text/html,<h1>hi</h1> 內容", website: "" },
      { to: "OT6", author: "Tester", body: "<img src=x onerror=alert(1)> 加油", website: "" },
      { to: "OT6", author: "Tester", body: "快來看 https://a.com 和 https://b.com 超棒", website: "" },
      { to: "OT6", author: "Tester", body: "快來看 www.a.com 以及 https://b.com 優惠", website: "" },
      { to: "OT6", author: "Bot", body: "正常長度的測試祝福短箋內容", website: "https://spam.example" },
      { to: "OT6", author: "Bot", body: "正常長度的測試祝福短箋內容", website: 123 },
      { to: "OT6", author: "Bot", body: "正常長度的測試祝福短箋內容", website: true },
      { to: "OT6", author: "Bot", body: "正常長度的測試祝福短箋內容", website: { url: "x" } },
      { to: "OT6", author: "Bot", body: "正常長度的測試祝福短箋內容", website: ["x"] }
    ];

    for (const payload of spamPayloads) {
      const result = validation.validateLetterInput(payload);
      assert.equal(result.ok, false, `Expected SPAM_DETECTED for ${JSON.stringify(payload)}`);
      assert.equal(result.status, 400);
      assert.equal(result.code, "SPAM_DETECTED");
    }

    // Clean input with zero-width chars and single URL passes cleanly
    const clean = validation.validateLetterInput({
      to: "wonyoung",
      author: " \u200BLucky\uFEFF DIVE ",
      body: "\u202E五週年快樂！\r\n永遠支持 IVE！",
      website: ""
    });
    assert.deepEqual(clean, {
      ok: true,
      data: {
        to: "wonyoung",
        toLabel: "致 張員瑛",
        author: "Lucky DIVE",
        body: "五週年快樂！\n永遠支持 IVE！"
      }
    });
  });
});

describe("4. Frontend sanitizeAndValidateClientInput (letters-client.js & member-page.js)", () => {
  const clientValidators = [
    { name: "scripts/letters-client.js", fn: lettersClient.sanitizeAndValidateClientInput },
    { name: "scripts/member-page.js", fn: memberPage.sanitizeAndValidateClientInput }
  ];

  for (const { name, fn } of clientValidators) {
    it(`${name}: blocks XSS/spam vectors, validates lengths, and normalizes clean input`, () => {
      assert.equal(typeof fn, "function");

      // Spam / XSS rejections
      for (const [author, body] of [
        ["XSS Test", "<script>alert(1)</script> test"],
        ["Tester", "請點 javascript:alert(1) 連結"],
        ["Tester", "test data:text/html,<script>1</script>"],
        ["Tester", "<img src=x onerror=alert(1)> hello"],
        ["Tester", "來看看 https://a.com 跟 https://b.com"],
        ["<script>x</script>", "正常的四字以上祝福短箋"]
      ]) {
        const res = fn(author, body);
        assert.equal(res.ok, false, `${name} should block (${author}, ${body})`);
        assert.equal(res.code, "SPAM_DETECTED");
      }

      // Empty / too-short body
      for (const shortBody of ["", "   ", "abc", "\u200B\u202E\uFEFFabc"]) {
        const res = fn("DIVE", shortBody);
        assert.equal(res.ok, false);
        assert.equal(res.code, "VALIDATION_ERROR");
      }

      // Oversize body (> 260) and oversize author (> 24)
      const overAuthor = fn("A".repeat(25), "五週年快樂，永遠支持 IVE！");
      assert.equal(overAuthor.ok, false);
      assert.equal(overAuthor.code, "VALIDATION_ERROR");

      const overBody = fn("DIVE", "星".repeat(261));
      assert.equal(overBody.ok, false);
      assert.equal(overBody.code, "VALIDATION_ERROR");

      // Clean normalization + default author
      const cleanDefaultAuthor = fn(" \u200B\uFEFF ", "  五週年\r\n快樂\u202E！  ");
      assert.deepEqual(cleanDefaultAuthor, {
        ok: true,
        author: "匿名 DIVE",
        body: "五週年\n快樂！"
      });

      const cleanNamed = fn("  \u200B安俞真守護者  ", "  Force\uFEFF 舞台真的太震撼了！  ");
      assert.deepEqual(cleanNamed, {
        ok: true,
        author: "安俞真守護者",
        body: "Force 舞台真的太震撼了！"
      });
    });
  }
});

describe("5. Full HTTP server security integration tests", () => {
  let server;
  let port;
  let baseUrl;
  let tempDir;
  let savedEnv;

  before(async () => {
    savedEnv = {
      DATABASE_URL: process.env.DATABASE_URL,
      POSTGRES_URL: process.env.POSTGRES_URL,
      ATELIER_DATA_FILE: process.env.ATELIER_DATA_FILE,
      ATELIER_ALLOWED_ORIGINS: process.env.ATELIER_ALLOWED_ORIGINS,
      ATELIER_RATE_LIMIT_POST_MAX: process.env.ATELIER_RATE_LIMIT_POST_MAX,
      ATELIER_RATE_LIMIT_POST_IP_MAX: process.env.ATELIER_RATE_LIMIT_POST_IP_MAX,
      ATELIER_RATE_LIMIT_READ_MAX: process.env.ATELIER_RATE_LIMIT_READ_MAX
    };

    delete process.env.DATABASE_URL;
    delete process.env.POSTGRES_URL;
    delete process.env.ATELIER_ALLOWED_ORIGINS;
    delete process.env.ATELIER_RATE_LIMIT_POST_MAX;
    delete process.env.ATELIER_RATE_LIMIT_POST_IP_MAX;
    delete process.env.ATELIER_RATE_LIMIT_READ_MAX;

    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "atelier-ive-sec-test-"));
    process.env.ATELIER_DATA_FILE = path.join(tempDir, "letters.json");
    resetStore();

    server = createAppServer();
    await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
    port = server.address().port;
    baseUrl = `http://127.0.0.1:${port}`;
  });

  after(async () => {
    if (server) {
      if (typeof server.closeAllConnections === "function") {
        server.closeAllConnections();
      }
      await new Promise((resolve) => server.close(resolve));
    }

    resetStore();

    for (const [key, val] of Object.entries(savedEnv || {})) {
      if (val === undefined) {
        delete process.env[key];
      } else {
        process.env[key] = val;
      }
    }

    if (tempDir && fs.existsSync(tempDir)) {
      fs.rmSync(tempDir, { recursive: true, force: true });
    }
  });

  it("blocks cross-origin Origin and Sec-Fetch-Site: cross-site with 403 FORBIDDEN_ORIGIN across API routes", async () => {
    const validToken = "sec_probe_token_0123456789abcdef";

    const crossOriginChecks = [
      { method: "GET", path: "/api/letters" },
      {
        method: "POST",
        path: "/api/letters",
        headers: {
          "Content-Type": "application/json",
          "X-Atelier-Client": "atelier-ive-web",
          "X-Atelier-Device-Token": validToken
        },
        body: JSON.stringify({
          to: "OT6",
          author: "Attacker",
          body: "Cross origin probe payload",
          website: ""
        })
      },
      {
        method: "POST",
        path: "/api/letters/seed-1/like",
        headers: {
          "X-Atelier-Client": "atelier-ive-web",
          "X-Atelier-Device-Token": validToken
        }
      },
      {
        method: "DELETE",
        path: "/api/letters/seed-1",
        headers: {
          "X-Atelier-Client": "atelier-ive-web",
          "X-Atelier-Device-Token": validToken
        }
      },
      { method: "GET", path: "/api/health" }
    ];

    for (const check of crossOriginChecks) {
      const res = await fetch(`${baseUrl}${check.path}`, {
        method: check.method,
        headers: {
          Origin: "https://evil.example",
          ...(check.headers || {})
        },
        body: check.body
      });
      assert.equal(res.status, 403, `Expected 403 on ${check.method} ${check.path}`);
      const payload = await res.json();
      assert.equal(payload.ok, false);
      assert.equal(payload.error.code, "FORBIDDEN_ORIGIN");
    }

    // Sec-Fetch-Site: cross-site -> 403 FORBIDDEN_ORIGIN
    for (const method of ["GET", "POST"]) {
      const res = await fetch(`${baseUrl}/api/letters`, {
        method,
        headers: {
          Origin: baseUrl,
          "Sec-Fetch-Site": "cross-site",
          ...(method === "POST"
            ? {
                "Content-Type": "application/json",
                "X-Atelier-Device-Token": validToken
              }
            : {})
        },
        body:
          method === "POST"
            ? JSON.stringify({ to: "OT6", author: "X", body: "Test payload", website: "" })
            : undefined
      });
      assert.equal(res.status, 403);
      const payload = await res.json();
      assert.equal(payload.error.code, "FORBIDDEN_ORIGIN");
    }
  });

  it("enforces Content-Type: application/json (415), X-Atelier-Client (400), and valid ID characters (400/404)", async () => {
    const validToken = "sec_probe_token_fedcba9876543210";

    // Content-Type: text/plain -> 415 UNSUPPORTED_MEDIA_TYPE
    const plainRes = await fetch(`${baseUrl}/api/letters`, {
      method: "POST",
      headers: {
        Origin: baseUrl,
        "Content-Type": "text/plain",
        "X-Atelier-Client": "atelier-ive-web",
        "X-Atelier-Device-Token": validToken
      },
      body: JSON.stringify({
        to: "OT6",
        author: "Tester",
        body: "Text plain content type probe",
        website: ""
      })
    });
    assert.equal(plainRes.status, 415);
    const plainData = await plainRes.json();
    assert.equal(plainData.ok, false);
    assert.equal(plainData.error.code, "UNSUPPORTED_MEDIA_TYPE");

    // X-Atelier-Client: evil-bot -> 400 INVALID_CLIENT
    const evilClientPost = await fetch(`${baseUrl}/api/letters`, {
      method: "POST",
      headers: {
        Origin: baseUrl,
        "Content-Type": "application/json",
        "X-Atelier-Client": "evil-bot",
        "X-Atelier-Device-Token": validToken
      },
      body: JSON.stringify({
        to: "OT6",
        author: "Bot",
        body: "Invalid client header probe",
        website: ""
      })
    });
    assert.equal(evilClientPost.status, 400);
    const evilClientData = await evilClientPost.json();
    assert.equal(evilClientData.ok, false);
    assert.equal(evilClientData.error.code, "INVALID_CLIENT");

    const evilClientGet = await fetch(`${baseUrl}/api/letters`, {
      headers: {
        Origin: baseUrl,
        "X-Atelier-Client": "python-urllib"
      }
    });
    assert.equal(evilClientGet.status, 400);
    assert.equal((await evilClientGet.json()).error.code, "INVALID_CLIENT");

    // Cross-origin Referer on mutating POST when Origin is absent -> 403 FORBIDDEN_ORIGIN
    const crossRefPost = await sendRawHttpRequest(
      port,
      "POST",
      "/api/letters",
      {
        Host: `127.0.0.1:${port}`,
        Referer: "https://evil.example/csrf.html",
        "Content-Type": "application/json",
        "X-Atelier-Client": "atelier-ive-web",
        "X-Atelier-Device-Token": validToken
      },
      JSON.stringify({
        to: "OT6",
        author: "Tester",
        body: "Cross origin referer probe",
        website: ""
      })
    );
    assert.equal(crossRefPost.status, 403);
    assert.equal(JSON.parse(crossRefPost.body).error.code, "FORBIDDEN_ORIGIN");

    // >2048-char URL -> 414 URI_TOO_LONG
    const longApiRes = await fetch(`${baseUrl}/api/letters?pad=${"a".repeat(2060)}`);
    assert.equal(longApiRes.status, 414);
    assert.equal((await longApiRes.json()).error.code, "URI_TOO_LONG");

    // Invalid ID characters on /like and DELETE -> 400 INVALID_ID
    for (const badPath of [
      "/api/letters/ltr$bad/like",
      "/api/letters/a%2Fb/like"
    ]) {
      const res = await sendRawHttpRequest(port, "POST", badPath, {
        Host: `127.0.0.1:${port}`,
        Origin: baseUrl,
        "X-Atelier-Client": "atelier-ive-web",
        "X-Atelier-Device-Token": validToken
      });
      assert.equal(res.status, 400, `Expected 400 for POST ${badPath}`);
      assert.equal(JSON.parse(res.body).error.code, "INVALID_ID");
    }

    for (const badPath of [
      "/api/letters/ltr$bad",
      "/api/letters/a%2Fb"
    ]) {
      const res = await sendRawHttpRequest(port, "DELETE", badPath, {
        Host: `127.0.0.1:${port}`,
        Origin: baseUrl,
        "X-Atelier-Client": "atelier-ive-web",
        "X-Atelier-Device-Token": validToken
      });
      assert.equal(res.status, 400, `Expected 400 for DELETE ${badPath}`);
      assert.equal(JSON.parse(res.body).error.code, "INVALID_ID");
    }

    // Dot-segments (raw or %2e%2e) -> 400 INVALID_ID or 404 NOT_FOUND
    for (const [method, dotPath] of [
      ["POST", "/api/letters/../like"],
      ["POST", "/api/letters/%2e%2e/like"],
      ["DELETE", "/api/letters/.."],
      ["DELETE", "/api/letters/%2e%2e"]
    ]) {
      const res = await sendRawHttpRequest(port, method, dotPath, {
        Host: `127.0.0.1:${port}`,
        Origin: baseUrl,
        "X-Atelier-Client": "atelier-ive-web",
        "X-Atelier-Device-Token": validToken
      });
      assert.ok(
        res.status === 400 || res.status === 404,
        `Expected 400 or 404 for ${method} ${dotPath}, got ${res.status}`
      );
      const parsed = JSON.parse(res.body);
      assert.equal(parsed.ok, false);
      if (res.status === 400) {
        assert.equal(parsed.error.code, "INVALID_ID");
      } else {
        assert.equal(parsed.error.code, "NOT_FOUND");
      }
    }
  });

  it("blocks token-rotation POST floods per IP when ATELIER_RATE_LIMIT_POST_IP_MAX=2", async (t) => {
    const prevPostIpMax = process.env.ATELIER_RATE_LIMIT_POST_IP_MAX;
    const prevPostMax = process.env.ATELIER_RATE_LIMIT_POST_MAX;

    t.after(() => {
      if (prevPostIpMax === undefined) delete process.env.ATELIER_RATE_LIMIT_POST_IP_MAX;
      else process.env.ATELIER_RATE_LIMIT_POST_IP_MAX = prevPostIpMax;

      if (prevPostMax === undefined) delete process.env.ATELIER_RATE_LIMIT_POST_MAX;
      else process.env.ATELIER_RATE_LIMIT_POST_MAX = prevPostMax;

      resetStore();
    });

    resetStore();
    delete process.env.ATELIER_RATE_LIMIT_POST_MAX;
    process.env.ATELIER_RATE_LIMIT_POST_IP_MAX = "2";

    const tokens = [
      "rotation_token_alpha_000111222333",
      "rotation_token_beta__444555666777",
      "rotation_token_gamma_888999000111"
    ];

    const post1 = await fetch(`${baseUrl}/api/letters`, {
      method: "POST",
      headers: {
        Origin: baseUrl,
        "Content-Type": "application/json",
        "X-Atelier-Client": "atelier-ive-web",
        "X-Atelier-Device-Token": tokens[0]
      },
      body: JSON.stringify({
        to: "OT6",
        author: "Rotator 1",
        body: "第一則 IP 限流測試短箋，獻給 IVE。",
        website: ""
      })
    });
    assert.equal(post1.status, 201);
    assert.equal(post1.headers.get("x-ratelimit-limit"), "2");
    assert.equal(post1.headers.get("x-ratelimit-remaining"), "1");

    const post2 = await fetch(`${baseUrl}/api/letters`, {
      method: "POST",
      headers: {
        Origin: baseUrl,
        "Content-Type": "application/json",
        "X-Atelier-Client": "atelier-ive-web",
        "X-Atelier-Device-Token": tokens[1]
      },
      body: JSON.stringify({
        to: "yujin",
        author: "Rotator 2",
        body: "第二則 IP 限流測試短箋，更換了新的裝置識別碼。",
        website: ""
      })
    });
    assert.equal(post2.status, 201);
    assert.equal(post2.headers.get("x-ratelimit-limit"), "2");
    assert.equal(post2.headers.get("x-ratelimit-remaining"), "0");

    const post3 = await fetch(`${baseUrl}/api/letters`, {
      method: "POST",
      headers: {
        Origin: baseUrl,
        "Content-Type": "application/json",
        "X-Atelier-Client": "atelier-ive-web",
        "X-Atelier-Device-Token": tokens[2]
      },
      body: JSON.stringify({
        to: "wonyoung",
        author: "Rotator 3",
        body: "第三則即使更換第三個裝置識別碼也應被同 IP 擋下。",
        website: ""
      })
    });
    assert.equal(post3.status, 429);
    const retryAfter = Number(post3.headers.get("retry-after"));
    assert.ok(Number.isFinite(retryAfter) && retryAfter >= 1);
    assert.equal(post3.headers.get("x-ratelimit-limit"), "2");
    assert.equal(post3.headers.get("x-ratelimit-remaining"), "0");
    const rlReset = Number(post3.headers.get("x-ratelimit-reset"));
    assert.ok(Number.isFinite(rlReset) && rlReset > 0);

    const post3Data = await post3.json();
    assert.equal(post3Data.ok, false);
    assert.equal(post3Data.error.code, "RATE_LIMITED");
  });

  it("enforces read endpoint rate limiting when ATELIER_RATE_LIMIT_READ_MAX=3", async (t) => {
    const prevReadMax = process.env.ATELIER_RATE_LIMIT_READ_MAX;

    t.after(() => {
      if (prevReadMax === undefined) delete process.env.ATELIER_RATE_LIMIT_READ_MAX;
      else process.env.ATELIER_RATE_LIMIT_READ_MAX = prevReadMax;

      resetStore();
    });

    resetStore();
    process.env.ATELIER_RATE_LIMIT_READ_MAX = "3";

    for (let i = 1; i <= 3; i += 1) {
      const okRes = await fetch(`${baseUrl}/api/letters`);
      assert.equal(okRes.status, 200, `Expected 200 on read attempt ${i}`);
      assert.equal(okRes.headers.get("x-ratelimit-limit"), "3");
      assert.equal(okRes.headers.get("x-ratelimit-remaining"), String(3 - i));
    }

    const limitedRes = await fetch(`${baseUrl}/api/letters`);
    assert.equal(limitedRes.status, 429);
    const retryAfter = Number(limitedRes.headers.get("retry-after"));
    assert.ok(Number.isFinite(retryAfter) && retryAfter >= 1);
    assert.equal(limitedRes.headers.get("x-ratelimit-limit"), "3");
    assert.equal(limitedRes.headers.get("x-ratelimit-remaining"), "0");
    assert.ok(Number(limitedRes.headers.get("x-ratelimit-reset")) > 0);

    const limitedData = await limitedRes.json();
    assert.equal(limitedData.ok, false);
    assert.equal(limitedData.error.code, "RATE_LIMITED");
  });

  it("serves /robots.txt and sets security headers on /, /members/yujin, /api/health, and /api/letters", async () => {
    const robotsRes = await fetch(`${baseUrl}/robots.txt`);
    assert.equal(robotsRes.status, 200);
    assert.match(robotsRes.headers.get("content-type") || "", /text\/plain/i);
    const robotsBody = await robotsRes.text();
    assert.match(robotsBody, /^Disallow:\s*\/api\/\s*$/m);

    for (const staticPath of ["/", "/members/yujin"]) {
      const res = await fetch(`${baseUrl}${staticPath}`);
      assert.equal(res.status, 200, `Expected 200 on ${staticPath}`);
      assert.ok(res.headers.get("content-security-policy"), `Missing CSP on ${staticPath}`);
      assert.equal(res.headers.get("x-frame-options"), "DENY");
      assert.equal(res.headers.get("x-content-type-options"), "nosniff");
      assert.ok(res.headers.get("referrer-policy"), `Missing Referrer-Policy on ${staticPath}`);
      assert.ok(res.headers.get("permissions-policy"), `Missing Permissions-Policy on ${staticPath}`);
    }

    for (const apiPath of ["/api/health", "/api/letters"]) {
      const res = await fetch(`${baseUrl}${apiPath}`);
      assert.equal(res.status, 200, `Expected 200 on ${apiPath}`);
      assert.equal(
        res.headers.get("content-security-policy"),
        "default-src 'none'; frame-ancestors 'none'"
      );
      assert.equal(res.headers.get("x-frame-options"), "DENY");
      assert.equal(res.headers.get("x-content-type-options"), "nosniff");
      assert.equal(res.headers.get("referrer-policy"), "no-referrer");
      assert.equal(res.headers.get("cross-origin-resource-policy"), "same-origin");
      assert.equal(res.headers.get("x-robots-tag"), "noindex, nofollow");
      assert.equal(res.headers.get("cache-control"), "no-store");
    }
  });
});
