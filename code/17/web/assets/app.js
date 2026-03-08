import React from "https://esm.sh/react@18.2.0";
import { createRoot } from "https://esm.sh/react-dom@18.2.0/client";
import htm from "https://esm.sh/htm@3.1.1";

const html = htm.bind(React.createElement);
const { useEffect, useMemo, useRef, useState } = React;

const DEFAULT_HINT = "登录后才可发送，返回为 SSE 流；支持 Shift+Enter 换行。";

function safeGet(storage, key, fallback) {
  try {
    const value = storage.getItem(key);
    return value ?? fallback;
  } catch {
    return fallback;
  }
}

function safeSet(storage, key, value) {
  try {
    storage.setItem(key, value);
  } catch {
    // ignore
  }
}

function normalizeHost(input) {
  const trimmed = input.trim().replace(/\/+$/, "");
  if (!/^https?:\/\//i.test(trimmed)) return "";
  return trimmed;
}

function labelText(role) {
  if (role === "user") return "你";
  if (role === "error") return "错误";
  return "模型";
}

function App() {
  const local = window.localStorage;
  const session = window.sessionStorage;

  const [host, setHost] = useState(() =>
    safeGet(local, "chat_host", window.location.origin),
  );
  const [username, setUsername] = useState(() => safeGet(local, "chat_user", "alice"));
  const [password, setPassword] = useState("123");
  const [model, setModel] = useState(() => safeGet(local, "chat_model", ""));
  const [token, setToken] = useState(() => safeGet(session, "chat_token", ""));
  const [status, setStatus] = useState(() =>
    token ? { state: "ok", text: "已登录" } : { state: "idle", text: "未登录" },
  );
  const [loginHint, setLoginHint] = useState("点击上方按钮即可登录。");
  const [chatHint, setChatHint] = useState(DEFAULT_HINT);
  const [messages, setMessages] = useState([]);
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const [lastError, setLastError] = useState("");

  const abortRef = useRef(null);
  const logRef = useRef(null);

  useEffect(() => {
    safeSet(local, "chat_host", host);
  }, [host]);

  useEffect(() => {
    safeSet(local, "chat_user", username);
  }, [username]);

  useEffect(() => {
    safeSet(local, "chat_model", model);
  }, [model]);

  useEffect(() => {
    if (token) {
      safeSet(session, "chat_token", token);
    } else {
      try {
        session.removeItem("chat_token");
      } catch {
        // ignore
      }
    }
  }, [token, session]);

  useEffect(() => {
    if (!logRef.current) return;
    logRef.current.scrollTop = logRef.current.scrollHeight;
  }, [messages]);

  const statusClass = useMemo(() => {
    if (status.state === "ok") return "status-badge status-ok";
    if (status.state === "busy") return "status-badge status-busy";
    return "status-badge status-idle";
  }, [status.state]);

  const canSend = token && !busy;

  function addMessage(role, text) {
    const id = typeof crypto !== "undefined" && crypto.randomUUID
      ? crypto.randomUUID()
      : `${Date.now()}-${Math.random().toString(16).slice(2)}`;
    setMessages((prev) => [...prev, { id, role, text }]);
    return id;
  }

  function appendToMessage(id, chunk) {
    setMessages((prev) =>
      prev.map((msg) => (msg.id === id ? { ...msg, text: msg.text + chunk } : msg)),
    );
  }

  async function handleLogin(event) {
    event.preventDefault();
    if (busy) return;
    const normalized = normalizeHost(host);
    if (!normalized) {
      setLoginHint("请填写正确的服务地址。");
      setLastError("服务地址无效");
      return;
    }

    setBusy(true);
    setStatus({ state: "busy", text: "登录中…" });
    setLoginHint("正在请求 token…");
    setLastError("");

    try {
      const resp = await fetch(`${normalized}/login`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          username: username.trim(),
          password,
        }),
      });
      if (!resp.ok) {
        const msg = await resp.text();
        throw new Error(`登录失败 (${resp.status}): ${msg || "unknown error"}`);
      }
      const data = await resp.json();
      setToken(data.token || "");
      setStatus({ state: "ok", text: "已登录" });
      setLoginHint("获取 token 成功，开始聊天吧！");
      setChatHint(DEFAULT_HINT);
    } catch (err) {
      console.error(err);
      setStatus({ state: "idle", text: "未登录" });
      setLoginHint(err.message || "登录失败");
      setLastError(err.message || "登录失败");
      setToken("");
    } finally {
      setBusy(false);
    }
  }

  function handleClear() {
    setMessages([]);
    setChatHint(DEFAULT_HINT);
    setLastError("");
  }

  function handleUseCurrentHost() {
    setHost(window.location.origin);
  }

  function handleStop() {
    if (abortRef.current) {
      abortRef.current.abort();
      abortRef.current = null;
    }
    setBusy(false);
    if (token) {
      setStatus({ state: "ok", text: "已登录" });
    } else {
      setStatus({ state: "idle", text: "未登录" });
    }
    setChatHint("已停止当前对话。");
  }

  async function handleSend(event) {
    event.preventDefault();
    if (!token) {
      setChatHint("请先登录获取 token。");
      return;
    }
    const message = draft.trim();
    if (!message || busy) return;

    addMessage("user", message);
    const modelId = addMessage("model", "");
    setDraft("");
    setBusy(true);
    setStatus({ state: "busy", text: "对话中…" });
    setChatHint("流式输出中…");
    setLastError("");

    const controller = new AbortController();
    abortRef.current = controller;

    try {
      await streamChat({
        host,
        token,
        message,
        model,
        signal: controller.signal,
        onToken: (chunk) => appendToMessage(modelId, chunk),
      });
      setChatHint("完成。");
      setStatus({ state: "ok", text: "已登录" });
    } catch (err) {
      if (err.name === "AbortError") {
        setChatHint("已停止当前对话。");
        setStatus({ state: "ok", text: "已登录" });
      } else {
        console.error(err);
        addMessage("error", err.message || "请求失败");
        setChatHint(err.message || "请求失败");
        setLastError(err.message || "请求失败");
        setStatus({ state: "idle", text: "需要重新登录" });
        setToken("");
      }
    } finally {
      setBusy(false);
      abortRef.current = null;
    }
  }

  function handleKeyDown(event) {
    if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault();
      if (canSend) {
        handleSend(event);
      }
    }
  }

  const streamState = busy ? "Streaming" : "Idle";

  return html`
    <div className="page">
      <div className="ambient"></div>
      <header className="hero">
        <section className="hero-card">
          <div className="eyebrow">Go Bootcamp · SSE Flow</div>
          <h1 className="hero-title">实时对话控制台</h1>
          <p className="hero-sub">
            这是一套基于 Go + SSE 的流式对话后端控制台。登录后即可
            发送消息并实时接收模型输出。
          </p>
          <div className="hero-actions">
            <button className="primary" type="button" onClick=${handleClear}>
              清空对话
            </button>
            <div className="pill">Streaming · Token-by-Token</div>
          </div>
        </section>
        <aside className="status-card">
          <div className="status-label">连接状态</div>
          <div className=${statusClass}>${status.text}</div>
          <div className="status-meta">
            Host: ${normalizeHost(host) || "未设置"}
          </div>
          <div className="status-meta">
            Token: ${token ? "已获取" : "未获取"}
          </div>
        </aside>
      </header>

      <main className="layout">
        <section className="panel">
          <div className="panel-title">访问设置</div>
          <form className="form" onSubmit=${handleLogin}>
            <label className="field">
              <span>服务地址</span>
              <input
                type="url"
                value=${host}
                onInput=${(e) => setHost(e.target.value)}
                placeholder="http://localhost:8082"
                required
              />
            </label>
            <div className="button-row">
              <button className="ghost" type="button" onClick=${handleUseCurrentHost}>
                使用当前地址
              </button>
            </div>
            <div className="field-row">
              <label className="field">
                <span>用户名</span>
                <input
                  type="text"
                  value=${username}
                  onInput=${(e) => setUsername(e.target.value)}
                  required
                />
              </label>
              <label className="field">
                <span>密码</span>
                <input
                  type="password"
                  value=${password}
                  onInput=${(e) => setPassword(e.target.value)}
                  required
                />
              </label>
            </div>
            <div className="button-row">
              <button className="primary" type="submit" disabled=${busy}>
                获取 Token
              </button>
            </div>
            <div className="hint">${loginHint}</div>
            ${lastError ? html`<div className="hint error-text">${lastError}</div>` : null}
          </form>
          <div className="divider"></div>
          <div className="panel-title">模型设置</div>
          <label className="field">
            <span>模型 ID（可选）</span>
            <input
              type="text"
              value=${model}
              onInput=${(e) => setModel(e.target.value)}
              placeholder="deepseek-v3-250324"
            />
          </label>
          <div className="hint small">不填写时使用服务端默认模型。</div>
        </section>

        <section className="chat-panel">
          <div className="chat-header">
            <div className="chat-title">对话</div>
            <div className="chip">${streamState}</div>
          </div>
          <div className="chat-log" ref=${logRef} aria-live="polite">
            ${messages.length === 0
              ? html`<div className="hint">还没有对话内容，发出第一条消息吧。</div>`
              : messages.map(
                  (msg) => html`
                    <div key=${msg.id} className=${`message ${msg.role}`}>
                      <div className="role">${labelText(msg.role)}</div>
                      <div className="bubble">${msg.text}</div>
                    </div>
                  `,
                )}
          </div>
          <form className="chat-form" onSubmit=${handleSend}>
            <label className="field">
              <span>输入消息</span>
              <textarea
                value=${draft}
                onInput=${(e) => setDraft(e.target.value)}
                onKeyDown=${handleKeyDown}
                placeholder="输入问题，Enter 发送，Shift+Enter 换行"
                disabled=${!token || busy}
              ></textarea>
            </label>
            <div className="button-row">
              <button className="primary" type="submit" disabled=${!canSend}>
                发送
              </button>
              <button className="ghost" type="button" onClick=${handleStop} disabled=${!busy}>
                停止
              </button>
            </div>
            <div className="hint">${chatHint}</div>
          </form>
        </section>
      </main>
    </div>
  `;
}

async function streamChat({ host, token, message, model, signal, onToken }) {
  const normalized = normalizeHost(host);
  if (!normalized) {
    throw new Error("服务地址无效");
  }

  const resp = await fetch(`${normalized}/chat`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ message, model: model || undefined }),
    signal,
  });

  if (!resp.ok || !resp.body) {
    const msg = await resp.text();
    throw new Error(`请求失败 (${resp.status}): ${msg || "unknown error"}`);
  }

  const reader = resp.body.getReader();
  const decoder = new TextDecoder("utf-8");
  let buffer = "";
  let currentEvent = "message";

  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const chunks = buffer.split("\n\n");
    buffer = chunks.pop() || "";

    for (const chunk of chunks) {
      for (const line of chunk.split("\n")) {
        if (line.startsWith("event: ")) {
          currentEvent = line.slice(7).trim() || "message";
          continue;
        }
        if (line.startsWith("data: ")) {
          const payload = line.slice(6);
          if (currentEvent === "error") {
            throw new Error(payload);
          }
          if (currentEvent === "done" || payload === "[DONE]") {
            return;
          }
          onToken(payload);
        }
      }
      currentEvent = "message";
    }
  }
}

const root = createRoot(document.getElementById("root"));
root.render(html`<${App} />`);