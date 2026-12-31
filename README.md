# 🚀 Digital Client Nurturing Agent (SNS Workbench / n8n Workflow)

An enterprise-grade, multi-channel client nurturing workflow engineered for **SNS Workbench** (n8n replica). It integrates **Groq Llama-3.3-70B**, cultural occasion intelligence, sector research, brand guardrails, and compliance governance.

---

## 📁 Repository Structure

```
.
├── digital_clients_nurturing_agent_workflow.json  # Complete n8n / SNS Workbench Workflow JSON
├── sample_requests.json                           # Ready-to-use sample Webhook payloads
├── generate_workflow.py                           # Python generator script for the workflow
└── README.md                                      # Documentation, API Specs & Architecture Ideas
```

---

## ⚙️ How to Import into SNS Workbench

1. Open your **SNS Workbench (n8n)** instance.
2. In the top right corner of the Workflows list, click **"Import from File"** (or press `Ctrl+I` / `Cmd+I`).
3. Select [`digital_clients_nurturing_agent_workflow.json`](./digital_clients_nurturing_agent_workflow.json).
4. Configure your environment variable / Groq API Key:
   - Provide `GROQ_API_KEY` in n8n environment variables OR pass `groq_api_key` directly in the webhook payload.
5. Click **"Save"** and toggle the workflow to **"Active"**.

---

## 🔄 Two-Phase Webhook Architecture

Unlike a basic chat trigger that mixes generation and sending in a single uncontrollable step, this workflow uses a **RESTful Webhook Trigger (`POST /webhook/nurturing-agent`)** with an explicit two-phase execution lifecycle:

```
[ Incoming Webhook (POST) ]
             │
      [ Route Action ]
             │
  ┌──────────┼─────────────────────────┐
  │ (generate_preview)                 │ (approve_and_send)
  ▼                                    ▼
[ Check Opt-In & Compliance ]       [ Authorize Dispatch (Bypass AI) ]
  │                                    │
[ Occasion & Industry Context ]     [ Dispatch Email & WhatsApp ]
  │                                    │
[ Groq Llama-3.3-70B Synthesis ]    [ Return Dispatch Audit Receipt ]
  │
[ Brand Governance & HTML Builder ]
  │
[ Return Live Preview Payload ]
```

---

## 📡 Webhook API Specifications

### Endpoint
- **Production URL**: `https://api.agents.snsihub.ai/webhook/digital-nurturing`
- **Test URL**: `https://api.agents.snsihub.ai/webhook-test/digital-nurturing`

---

### Phase 1: `generate_preview`
Synthesizes executive copy, applies brand governance, and generates Gmail/Outlook responsive HTML (`#064EE3` brand header) and WhatsApp messaging without sending anything.

#### Example Request:
```bash
curl -X POST https://api.agents.snsihub.ai/webhook/digital-nurturing \
  -H "Content-Type: application/json" \
  -d '{
    "action": "generate_preview",
    "campaign_type": "newsletter",
    "client_info": {
      "name": "Sarah Jenkins",
      "email": "sarah.jenkins@acmecorp.com",
      "company": "Acme Global Technologies",
      "sector": "Technology",
      "role": "Chief Technology Officer",
      "opt_in": true
    },
    "campaign_brief": {
      "topic": "Autonomous AI Agents in Enterprise Workflow Orchestration",
      "key_points": [
        "Transitioning from passive LLM chat to proactive event-driven workflows",
        "ROI benchmark: 42% reduction in manual data reconciliations",
        "Governance frameworks: Zero-trust LLM guardrails & sandboxing"
      ],
      "cta_label": "Read the Whitepaper",
      "cta_url": "https://snssquare.com/insights/enterprise-ai-agents"
    }
  }'
```

#### Successful Response:
```json
{
  "success": true,
  "action": "generate_preview",
  "preview_id": "prev_k9z2a_8df1",
  "status": "SYNTHESIZED_PREVIEW",
  "campaign_type": "newsletter",
  "recipient": {
    "name": "Sarah Jenkins",
    "email": "sarah.jenkins@acmecorp.com",
    "company": "Acme Global Technologies",
    "sector": "Technology"
  },
  "subject": "SNS Square Strategic Briefing: Autonomous AI Agents in Enterprise Orchestration",
  "preview_text": "Tailored insights for Sarah Jenkins on autonomous workflow intelligence...",
  "html_email": "<!DOCTYPE html>...",
  "whatsapp_copy": "*Dear Sarah*, here is our latest executive briefing on Autonomous AI Agents: https://snssquare.com/insights/enterprise-ai-agents",
  "guardrails": {
    "zero_fabrication_validated": true,
    "prompt_leakage_scrubbed": true,
    "url_whitelist_verified": ["https://snssquare.com/insights/enterprise-ai-agents"],
    "brand_template": "SNS Square 640px Responsive (#064EE3)"
  },
  "simulated_client_preview": {
    "sender_name": "SNS Square Executive Briefings",
    "sender_email": "briefings@snssquare.com",
    "recipient_display": "Sarah Jenkins <sarah.jenkins@acmecorp.com>",
    "subject_line": "SNS Square Strategic Briefing...",
    "snippet": "Tailored insights for Sarah Jenkins..."
  }
}
```

---

### Phase 2: `approve_and_send`
Dispatches the exact approved copy directly to Email (SMTP/Resend/SendGrid) and WhatsApp. **Completely bypasses AI regeneration to guarantee zero content drift.**

#### Example Request:
```bash
curl -X POST http://localhost:5678/webhook/nurturing-agent \
  -H "Content-Type: application/json" \
  -d '{
    "action": "approve_and_send",
    "channels": ["email", "whatsapp"],
    "client_info": {
      "name": "Sarah Jenkins",
      "email": "sarah.jenkins@acmecorp.com",
      "phone": "+14155552671",
      "company": "Acme Global Technologies",
      "opt_in": true
    },
    "approved_content": {
      "preview_id": "prev_k9z2a_8df1",
      "subject": "SNS Square Strategic Briefing: Autonomous AI Agents in Enterprise Orchestration",
      "html_email": "<!DOCTYPE html>...",
      "whatsapp_copy": "*Dear Sarah*, here is our latest executive briefing on Autonomous AI Agents..."
    }
  }'
```

---

## 🎯 6 Supported Campaign Types

1. **`newsletter`**: Multi-perspective analytical briefings with 4 strategic foundation pillars (Executive Summary, Industry Pulse, Strategic Insights, Tactical Takeaways).
2. **`occasion`**: Warm, culturally respectful greetings across 29 regional and global festivals (Diwali, Pongal, Christmas, Eid, New Year, etc.) — strictly non-commercial.
3. **`promotional`**: Value-driven platform updates, enterprise ROI benchmarks, and case studies.
4. **`follow_up`**: Contextual client re-engagement referencing prior touchpoints.
5. **`event_invitation`**: Structured webinar/roundtable invitations with agenda, speaker details, and registration CTA.
6. **`announcement`**: Corporate milestones, platform upgrades, and leadership announcements.

---

## 💡 Strategic Ideas & Recommendations for SNS Workbench

### 1. **Webhook Trigger Advantages over Chat Trigger**
- **Automated CRM Integration**: Can be triggered automatically by HubSpot, Salesforce, or PostgreSQL when client milestones occur.
- **Micro-Frontend Live Preview**: Your web UI / React portal can call `generate_preview`, render the preview in an `iframe` or `ClientEmailPreview` modal, and provide human editors an "Approve & Send" button.
- **Scheduled Batch Dispatch**: Cron orchestrators can trigger batch nurturing campaigns for specific client segments via simple HTTP POST calls.

### 2. **Dynamic Tone Adaptation based on Client Seniority**
- Automatically adjust copy style depending on client role:
  - **C-Suite (CEO/CTO/CIO)**: High-level ROI metrics, strategic positioning, succinct bullet points.
  - **VP / Director level**: Operational execution, framework comparisons, implementation velocity.

### 3. **Automated A/B Subject Line Generation**
- Return 2 candidate subject lines (e.g. *Metric-Driven* vs. *Visionary*) in the preview response, allowing account managers to choose the best variation with one click.

### 4. **WhatsApp Interactive Buttons Integration**
- Integrate WhatsApp Cloud API interactive message templates with quick-reply buttons (e.g., `[View Report]`, `[Book 15-min Call]`).

### 5. **Engagement Webhook Loop (Closed Feedback Loop)**
- Connect SendGrid/Resend delivery and click webhooks back into SNS Workbench to update client engagement scores automatically in your database.

## Campaign workbench additions

The static workbench now supports browser-local draft recovery (30-second autosave), five newsletter industry presets, four header/layout presets, per-recipient batch subject editing with `{{name}}`, `{{company}}`, `{{sector}}`, and `{{city}}` tokens, and scheduled batch dispatch. Scheduled jobs persist in local storage and run only while this page is open at the scheduled time; if the page is closed at the deadline, the job is retained as missed and is not sent automatically. For reliable background scheduling, move the queue into an always-on backend/automation scheduler.

Batch dispatch now marks a recipient accepted only when Brevo or the webhook returns a successful HTTP status, and failures are no longer counted as delivered. Email open/click tracking still requires a public tracking pixel/link endpoint and a provider event webhook with storage; browser-only code cannot receive those events. The current dispatch log therefore labels engagement tracking unavailable instead of inferring recipient engagement from a successful send response.

---

## 🛡️ Enterprise 12-Feature Platform Capabilities Implementation

The client nurturing agent has been enhanced with 12 enterprise-grade capabilities across `index.html` and `unsubscribe_webapp.gs`, maintaining full backward compatibility and zero modifications to SNS Workbench workflow files:

1. **Client Intelligence and Account Context**: Dynamic client profiles (`#page-client-profile`) displaying verified contact details from Google Sheets CRM, expressed interests, notes, and a complete interaction timeline. Verified facts are strictly separated from inferred/public research.
2. **AI Content Quality and Factual Validation**: Built-in validation engine (`executeFactualValidation`) auditing generated copy against the campaign brief, detecting unsupported numerical claims, insecure URLs, and unverified absolute guarantees.
3. **Email Deliverability & Reputation Management**: Dedicated analytics dashboard (`#page-deliverability`) tracking delivered, bounced, spam complaints, and uncertain sends. Authoritative SPF/DKIM/DMARC status is explicitly reported as unverified until DNS records are certified.
4. **Campaign Approval & Pre-Dispatch Governance**: Multi-point pre-dispatch checklist modal (`#modal-predispatch-checklist`) enforcing consent verification, factual validation pass, and required approver staff identity prior to production dispatch.
5. **Recovery and Retry Management**: Deterministic idempotency ledger (`sns_send_idempotency_ledger`), bounded queue recovery, manual reconciliation modal for uncertain sends, and backend `reconcile_uncertain` action.
6. **Unified Unsubscribe and Contact Preferences**: Public and in-app unsubscribe flows with sticky multi-row suppression, preference categories, and communication frequency options (`updatePreferencesBackend_`).
7. **Lead and Client Lifecycle Management**: Full lifecycle state machine (`NEW_PROSPECT`, `DEMO_SCHEDULED`, `DEMO_COMPLETED`, `NURTURING`, `SALES_FOLLOWUP_REQUIRED`, `CONVERTED`, `INACTIVE`) with mandatory transition reasons and audit logging.
8. **Human Handoff and Sales Follow-Up Tasks**: Actionable task queue (`#page-followup-tasks`) generated strictly from explicit client engagement signals (demo requests, scheduled follow-ups, reply notes). Opens and clicks are never treated as buying intent.
9. **Campaign-to-Revenue Attribution**: Stable campaign-to-outcome tracker (`#page-attribution`) associating campaign IDs with downstream business milestones (`DEMO_BOOKED`, `OPPORTUNITY_CREATED`, `CONVERTED`).
10. **Campaign Templates and Content Library**: Multi-category approved template repository (`#page-template-library`) with built-in versioning, duplication, draft loading, and category filters.
11. **Integration Health Monitoring**: Real-time dependency telemetry matrix (`#page-health`) performing safe, non-destructive health checks across Workbench, Groq, Tavily, Apps Script, Google Sheets, Google Calendar, and Brevo without exposing secrets.
12. **Automated Regression and E2E Test Suite**: In-browser deterministic test runner (`#page-regression-tests` and `run_local_regression_suite.js`) executing 12 test suites covering all platform capabilities with zero real marketing emails sent.

### Running Automated Regression Tests
To execute the automated regression test suite from the terminal:
```bash
node run_local_regression_suite.js
```
All 12 test suites execute deterministically using mocked environments, certifying complete functional integrity.
