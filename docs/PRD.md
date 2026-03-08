**Document Meta**
Document Name: <Project Name> Product Design Document
Version: v0.1
Status: Draft
Owner: <Name>
Reviewers: <Names>
Last Updated: <YYYY-MM-DD>

**Background & Goals**
Background: <Why this project exists and what problem it solves>
Goal: <Primary outcome, e.g., a Go SSE streaming backend with real-time model responses>
Success Metrics:
1. <TTFB target>
2. <Stream completion rate>
3. <Error rate>
4. <Demo pass rate>
Out of Scope: <Explicitly list what will not be built>

**Users & Scenarios**
Target Users: <Learners / Developers / Internal team>
Primary Scenario: <Login -> Send message -> Stream response -> Finish>
Secondary Scenarios:
1. <Troubleshoot model access>
2. <Demonstrate streaming UI>

**Scope**
Must Have (P0):
1. POST /login returns JWT
2. POST /chat returns SSE stream
3. GET /healthz for health checks
4. GET / serves the frontend
Nice to Have (P1):
1. Stop generation
2. Model selection in UI
3. Basic request validation feedback
Not Doing (Out of Scope):
1. Multi-tenant billing
2. Persistent chat history
3. Full user management

**Functional Spec**
Authentication:
1. Issue JWT on login
2. Require JWT for /chat
Streaming:
1. SSE response with text/event-stream
2. Chunked tokens flushed to client
3. Graceful end event
Error Handling:
1. 400 for invalid input
2. 401 for auth failures
3. 502 for upstream model errors
4. 500 for server errors

**API Design**
POST /login
Request: {"username":"alice","password":"123"}
Response: {"token":"<jwt>"}

POST /chat
Headers: Authorization: Bearer <jwt>
Request: {"message":"Hello","model":"<optional>"}
Response: SSE stream

GET /healthz
Response: ok

**Frontend UX**
Objectives:
1. Clear login state
2. Real-time streaming display
3. Simple error messaging
Pages:
1. Single page UI with login panel and chat panel
Key Interactions:
1. Login unlocks chat input
2. Streaming updates message bubble
3. Stop button cancels request

**Backend Architecture**
Entry Point: cmd/chatserver/main.go
Core Modules:
1. server.go for routes and handlers
2. middleware.go for auth, logging, recover, CSP
3. frontend.go for static embed
Model Integration:
1. API key from env
2. Model ID from env or request override

**Security & Compliance**
1. Never expose API key to frontend
2. JWT expiration and signature
3. Log redaction for secrets

**Performance & Reliability**
Targets:
1. Stream start under <X ms>
2. Stable SSE under <N concurrent streams>
Timeouts:
1. Upstream model timeout
2. Client disconnect detection

**Observability**
Logging:
1. Request method/path
2. Duration
3. Model error reason
Health Check:
1. /healthz returns 200

**Cost & Limits**
Cost Drivers:
1. Model token usage
Limits:
1. Max request size
2. Max stream duration
3. Basic rate limit

**Testing Strategy**
Unit Tests:
1. JWT validation
2. SSE formatting
3. Error branches
E2E Tests:
1. Login -> Chat -> Stream -> Done
2. Invalid token -> 401

**Release & Rollback**
Release:
1. Single binary deployment
2. Optional Docker image
Rollback:
1. Revert to last stable build
2. Disable /chat if upstream is degraded

**Milestones**
1. Spec sign-off: <date>
2. SSE prototype: <date>
3. End-to-end demo: <date>
4. Release candidate: <date>

**Risks & Mitigations**
1. Model not activated
Mitigation: startup checks and clear error message
2. Frontend SSE parsing fails
Mitigation: fallback to console logs and validation

**Open Questions**
1. Do we allow multiple model providers?
2. Do we store chat history later?

**Acceptance Criteria**
1. Login returns JWT
2. /chat streams tokens over SSE
3. Frontend renders stream in real time
4. /healthz returns 200
