# Email AI Summarizer: Gmail → Claude → Google Sheets (n8n)

An n8n automation that reads every new email, uses Claude AI to **summarise it,
sort it, rate its priority and draft a reply**, then saves everything as a row in
Google Sheets. A business owner can open one sheet and see what needs attention
first, without reading 100 emails.

```
Gmail Trigger ──► Claude: Analyse Email ──► Parse & Clean ──► Save to Google Sheets
 (new email)      (HTTP, Anthropic API)     (validate JSON)    (append row)
```

## What each row contains
| Column | Example |
|---|---|
| received_at | 2026-11-27T09:15:00Z |
| from | Priya Nair <priya@example.com> |
| subject | Quote for 200 custom T-shirts |
| summary | Priya wants a price for 200 printed T-shirts for 5 Dec. |
| category | sales lead · customer support · invoice/payment · meeting · newsletter · spam · other |
| priority | high · medium · low |
| action_needed | Send quote by Friday |
| reply_draft | Hi Priya, thank you for reaching out… |
| parse_ok | true (false means the AI reply needs a manual check) |

See [`sample_output.csv`](sample_output.csv) for example rows.

## Why it is reliable
- **Strict JSON prompt:** Claude must return fixed fields and must not invent facts
- **Validation:** unknown categories or priorities fall back to safe defaults
- **Never loses an email:** if the AI reply can't be parsed, the row is still saved
  with `parse_ok = false` and "Review manually"
- **Retries:** the API call retries 3 times if the network fails
- **No secrets in the file:** the API key is stored in an n8n credential, not in the JSON
- **Long emails are trimmed** to 6,000 characters to keep cost low
- **Tested:** 10 automated tests cover the parser, the request body, the Code node and the wiring

## Setup (about 15 minutes)
1. **Start n8n:** use [n8n Cloud](https://n8n.io) or run it yourself with `npx n8n`
   (or Docker), then open http://localhost:5678
2. **Import:** go to Workflows → Import from File → `email-ai-summarizer.json`
3. **Gmail Trigger:** create a Gmail OAuth2 credential and select it
4. **Claude: Analyse Email:** create a **Header Auth** credential with
   - Name: `x-api-key`
   - Value: your Anthropic API key
5. **Google Sheets:** create a sheet with the column headers from the table above in
   row 1, connect a Google Sheets OAuth2 credential, and paste the sheet URL into
   *Document*
6. Click **Test workflow**, send yourself an email, check the sheet, then **Activate** it

## Customise for a client
- Change the categories or rules in `SYSTEM_PROMPT` inside `build_workflow.py`, then
  run `python build_workflow.py` to regenerate the workflow
- Change `MODEL` to use a different Claude model
- Add an **IF** node after *Parse & Clean* (`priority = high`) to send a Slack,
  WhatsApp or Telegram alert
- Swap the Gmail Trigger for Outlook, IMAP or a form webhook

## Project structure
```
email-ai-summarizer.json   Import this into n8n
build_workflow.py          Generates the workflow (keeps the Code node in sync)
parseSummary.js            Response parser used in the Code node
workflow.test.js           Tests (Node.js 18+)
sample_output.csv          Example output rows
```

## Run tests
```bash
npm test          # or: node --test workflow.test.js
```

---
Built by Sampathkumar Ramasamy · sampathkumarramasamy71@gmail.com
