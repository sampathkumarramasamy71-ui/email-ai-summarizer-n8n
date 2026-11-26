// Turns Claude's reply into clean, validated fields for the spreadsheet.
// The same function is embedded in the n8n Code node (see build_workflow.py).
// PARSER_START
function parseSummary(raw) {
  const CATEGORIES = ['sales lead', 'customer support', 'invoice/payment', 'meeting', 'newsletter', 'spam', 'other'];
  const PRIORITIES = ['high', 'medium', 'low'];
  const text = String(raw || '').trim();
  let data = null;
  try {
    const cleaned = text.replace(/```(?:json)?/gi, '');
    const start = cleaned.indexOf('{');
    const end = cleaned.lastIndexOf('}');
    if (start !== -1 && end > start) data = JSON.parse(cleaned.slice(start, end + 1));
  } catch (e) {
    data = null;
  }
  if (!data || typeof data !== 'object') {
    return {
      summary: text.slice(0, 300) || 'No summary returned',
      category: 'other',
      priority: 'medium',
      action_needed: 'Review manually',
      reply_draft: '',
      parse_ok: false,
    };
  }
  const pick = (v, allowed, dflt) => {
    const s = String(v || '').toLowerCase().trim();
    return allowed.includes(s) ? s : dflt;
  };
  return {
    summary: String(data.summary || '').slice(0, 500),
    category: pick(data.category, CATEGORIES, 'other'),
    priority: pick(data.priority, PRIORITIES, 'medium'),
    action_needed: String(data.action_needed || 'None').slice(0, 300),
    reply_draft: String(data.reply_draft || '').slice(0, 1000),
    parse_ok: true,
  };
}
// PARSER_END

if (typeof module !== 'undefined') module.exports = { parseSummary };
