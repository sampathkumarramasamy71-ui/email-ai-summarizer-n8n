"""Builds email-ai-summarizer.json for n8n.

Keeps the n8n Code node in sync with parseSummary.js (which has tests).
Run:  python build_workflow.py
"""
import json
import re
from pathlib import Path

ROOT = Path(__file__).parent
MODEL = "claude-haiku-4-5"

SYSTEM_PROMPT = (
    "You are an email assistant for a busy small-business owner. "
    "Read the email and reply with ONLY a JSON object, no other text, with these keys: "
    "summary (1-2 plain sentences), "
    "category (one of: sales lead, customer support, invoice/payment, meeting, newsletter, spam, other), "
    "priority (high, medium or low; high means money, an angry customer or a deadline within 48 hours), "
    "action_needed (short instruction, or None), "
    "reply_draft (a short polite reply the owner could send, or empty for newsletters and spam). "
    "Never invent facts that are not in the email."
)

js = (ROOT / "parseSummary.js").read_text(encoding="utf-8")
parser = re.search(r"// PARSER_START\n(.*?)// PARSER_END", js, re.S).group(1)

code_node_js = parser + """
// ---- n8n: combine the original email with Claude's analysis ----
const email = $('Gmail Trigger').item.json;
const apiText = ($json.content || []).map(b => b.text || '').join('');
const result = parseSummary(apiText);
return {
  json: {
    received_at: email.date || new Date().toISOString(),
    from: (email.from && email.from.text) || '',
    subject: email.subject || '',
    ...result,
  },
};
"""

json_body = (
    "={{ JSON.stringify({ model: '" + MODEL + "', max_tokens: 600, "
    "system: " + json.dumps(SYSTEM_PROMPT).replace("'", "\\'") + ", "
    "messages: [{ role: 'user', content: "
    "'From: ' + (($json.from && $json.from.text) || '') + "
    "'\\nSubject: ' + ($json.subject || '') + "
    "'\\n\\n' + String($json.text || '').slice(0, 6000) }] }) }}"
)

workflow = {
    "name": "Email AI Summarizer → Google Sheets",
    "nodes": [
        {
            "id": "a1f0c6e2-0001-4c1a-9a01-000000000001",
            "name": "Gmail Trigger",
            "type": "n8n-nodes-base.gmailTrigger",
            "typeVersion": 1.2,
            "position": [0, 0],
            "parameters": {
                "pollTimes": {"item": [{"mode": "everyMinute"}]},
                "simple": False,
                "filters": {"labelIds": ["INBOX"]},
                "options": {},
            },
        },
        {
            "id": "a1f0c6e2-0002-4c1a-9a01-000000000002",
            "name": "Claude: Analyse Email",
            "type": "n8n-nodes-base.httpRequest",
            "typeVersion": 4.2,
            "position": [260, 0],
            "parameters": {
                "method": "POST",
                "url": "https://api.anthropic.com/v1/messages",
                "authentication": "genericCredentialType",
                "genericAuthType": "httpHeaderAuth",
                "sendHeaders": True,
                "headerParameters": {"parameters": [
                    {"name": "anthropic-version", "value": "2023-06-01"},
                    {"name": "content-type", "value": "application/json"},
                ]},
                "sendBody": True,
                "specifyBody": "json",
                "jsonBody": json_body,
                "options": {"timeout": 60000},
            },
            "retryOnFail": True,
            "maxTries": 3,
            "waitBetweenTries": 3000,
        },
        {
            "id": "a1f0c6e2-0003-4c1a-9a01-000000000003",
            "name": "Parse & Clean",
            "type": "n8n-nodes-base.code",
            "typeVersion": 2,
            "position": [520, 0],
            "parameters": {"mode": "runOnceForEachItem", "jsCode": code_node_js},
        },
        {
            "id": "a1f0c6e2-0004-4c1a-9a01-000000000004",
            "name": "Save to Google Sheets",
            "type": "n8n-nodes-base.googleSheets",
            "typeVersion": 4.5,
            "position": [780, 0],
            "parameters": {
                "operation": "append",
                "documentId": {"__rl": True, "mode": "url", "value": ""},
                "sheetName": {"__rl": True, "mode": "name", "value": "Sheet1"},
                "columns": {"mappingMode": "autoMapInputData", "value": {}},
                "options": {},
            },
        },
    ],
    "connections": {
        "Gmail Trigger": {"main": [[{"node": "Claude: Analyse Email", "type": "main", "index": 0}]]},
        "Claude: Analyse Email": {"main": [[{"node": "Parse & Clean", "type": "main", "index": 0}]]},
        "Parse & Clean": {"main": [[{"node": "Save to Google Sheets", "type": "main", "index": 0}]]},
    },
    "settings": {"executionOrder": "v1"},
    "pinData": {},
}

out = ROOT / "email-ai-summarizer.json"
out.write_text(json.dumps(workflow, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
print(f"Wrote {out}")
