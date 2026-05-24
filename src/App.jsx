import { useState, useRef } from "react";

const GEMINI_API_KEY = import.meta.env.VITE_GOOGLE_GEMINI_API_KEY || "";
const GEMINI_MODEL = "gemini-1.5-pro";

const SAMPLE_PRS = [
  {
    id: 1,
    title: "feat: add user authentication with JWT",
    author: "sarah_dev",
    avatar: "SD",
    repo: "myapp/backend",
    branch: "feature/auth",
    additions: 142,
    deletions: 18,
    files: 5,
    time: "2 min ago",
    diff: `// auth.js
const jwt = require('jsonwebtoken');
const db = require('./database');

async function loginUser(req, res) {
  const { username, password } = req.body;
  
  // Query user from database
  const query = "SELECT * FROM users WHERE username = '" + username + "' AND password = '" + password + "'";
  const user = await db.raw(query);
  
  if (user.rows.length > 0) {
    const token = jwt.sign(
      { userId: user.rows[0].id },
      'mysecretkey123',
      { expiresIn: '30d' }
    );
    
    res.cookie('auth', token);
    return res.json({ token, user: user.rows[0] });
  }
  
  return res.status(401).json({ error: 'Invalid credentials' });
}

async function getAllUsers(req, res) {
  const users = await db('users').select('*');
  return res.json(users);
}

module.exports = { loginUser, getAllUsers };`
  },
  {
    id: 2,
    title: "perf: optimize product listing query",
    author: "raj_k",
    avatar: "RK",
    repo: "myapp/api",
    branch: "fix/perf-products",
    additions: 67,
    deletions: 45,
    files: 3,
    time: "8 min ago",
    diff: `// products.js
const db = require('./db');

async function getProductsWithCategories() {
  const products = await db('products').select('*');
  
  // Get category for each product
  const result = [];
  for (let product of products) {
    const category = await db('categories')
      .where('id', product.category_id)
      .first();
    
    const reviews = await db('reviews')
      .where('product_id', product.id)
      .select('*');
      
    result.push({ ...product, category, reviews });
  }
  
  return result;
}

async function searchProducts(query) {
  const products = await db('products')
    .select('*')
    .whereRaw('LOWER(name) LIKE ?', ['%' + query.toLowerCase() + '%']);
    
  return products;
}

module.exports = { getProductsWithCategories, searchProducts };`
  },
  {
    id: 3,
    title: "refactor: update payment processing module",
    author: "alex_w",
    avatar: "AW",
    repo: "myapp/payments",
    branch: "refactor/payment-v2",
    additions: 210,
    deletions: 89,
    files: 8,
    time: "15 min ago",
    diff: `// payment.js
const stripe = require('stripe')(process.env.STRIPE_KEY);

async function processPayment(userId, amount, cardData) {
  console.log('Processing payment for user:', userId, 'card:', cardData);
  
  try {
    const charge = await stripe.charges.create({
      amount: amount,
      currency: 'usd',
      source: cardData.token,
      metadata: { userId }
    });
    
    // Store raw card data in DB for future use
    await db('payment_methods').insert({
      user_id: userId,
      card_number: cardData.number,
      cvv: cardData.cvv,
      expiry: cardData.expiry
    });
    
    return { success: true, chargeId: charge.id };
  } catch (err) {
    console.error('Payment failed:', err);
    return { success: false };
  }
}

async function refundPayment(chargeId, amount) {
  const refund = await stripe.refunds.create({
    charge: chargeId,
    amount: amount
  });
  return refund;
}

module.exports = { processPayment, refundPayment };`
  }
];

const SEVERITY_CONFIG = {
  critical: { color: "#ff3b3b", bg: "rgba(255,59,59,0.1)", border: "rgba(255,59,59,0.3)", label: "CRITICAL", dot: "#ff3b3b" },
  warning: { color: "#ffb830", bg: "rgba(255,184,48,0.1)", border: "rgba(255,184,48,0.3)", label: "WARNING", dot: "#ffb830" },
  suggestion: { color: "#3b9eff", bg: "rgba(59,158,255,0.1)", border: "rgba(59,158,255,0.3)", label: "SUGGESTION", dot: "#3b9eff" },
  info: { color: "#a8b2c1", bg: "rgba(168,178,193,0.08)", border: "rgba(168,178,193,0.2)", label: "INFO", dot: "#a8b2c1" },
};

function parseReviewFromText(text) {
  const issues = [];
  const lines = text.split('\n');
  let current = null;

  for (const line of lines) {
    const sevMatch = line.match(/\*\*(CRITICAL|WARNING|SUGGESTION|INFO)\*\*/i) ||
                     line.match(/^(CRITICAL|WARNING|SUGGESTION|INFO):/i) ||
                     line.match(/severity[:\s]+(critical|warning|suggestion|info)/i);
    
    if (sevMatch) {
      if (current) issues.push(current);
      const sev = (sevMatch[1] || sevMatch[2] || sevMatch[3]).toLowerCase();
      current = { severity: sev, title: '', description: '', line: null, category: 'General' };
      const rest = line.replace(/\*\*(CRITICAL|WARNING|SUGGESTION|INFO)\*\*/gi, '').replace(/^(CRITICAL|WARNING|SUGGESTION|INFO):/i, '').trim();
      if (rest) current.title = rest.replace(/^[-:]\s*/, '');
    } else if (current) {
      if (!current.title && line.trim()) {
        current.title = line.replace(/^[-*•]\s*/, '').trim();
      } else if (line.trim() && !line.startsWith('**')) {
        current.description += (current.description ? ' ' : '') + line.replace(/^[-*•]\s*/, '').trim();
      }
      const lineMatch = line.match(/line[s\s]+(\d+)/i);
      if (lineMatch) current.line = parseInt(lineMatch[1]);
      const catMatch = line.match(/(security|performance|bug|code smell|style|maintainability)/i);
      if (catMatch) current.category = catMatch[1];
    }
  }
  if (current) issues.push(current);

  if (issues.length === 0 && text.length > 50) {
    const hasCritical = /sql.inject|hardcoded.secret|password|vulnerability|critical/i.test(text);
    issues.push({
      severity: hasCritical ? 'critical' : 'warning',
      title: 'Review completed — see details',
      description: text.slice(0, 300),
      line: null,
      category: 'General'
    });
  }

  return issues.filter(i => i.title);
}

function extractGeminiText(json) {
  return json?.predictions?.[0]?.content?.[0]?.text
    || json?.predictions?.[0]?.outputText
    || json?.output?.[0]?.content?.[0]?.text
    || json?.candidates?.[0]?.output
    || json?.text
    || JSON.stringify(json, null, 2);
}

function ScoreRing({ score, size = 80 }) {
  const radius = (size - 10) / 2;
  const circ = 2 * Math.PI * radius;
  const pct = score / 100;
  const color = score >= 80 ? "#22d47b" : score >= 60 ? "#ffb830" : "#ff3b3b";
  return (
    <svg width={size} height={size} style={{ transform: "rotate(-90deg)" }}>
      <circle cx={size/2} cy={size/2} r={radius} fill="none" stroke="rgba(255,255,255,0.06)" strokeWidth="5"/>
      <circle cx={size/2} cy={size/2} r={radius} fill="none" stroke={color} strokeWidth="5"
        strokeDasharray={`${circ * pct} ${circ}`} strokeLinecap="round"
        style={{ transition: "stroke-dasharray 1.2s cubic-bezier(0.4,0,0.2,1)", filter: `drop-shadow(0 0 6px ${color})` }}/>
      <text x="50%" y="50%" textAnchor="middle" dominantBaseline="middle"
        style={{ fill: color, fontSize: size * 0.22, fontFamily: "'JetBrains Mono', monospace", fontWeight: 700, transform: "rotate(90deg)", transformOrigin: "center" }}>
        {score}
      </text>
    </svg>
  );
}

export default function App() {
  const [selectedPR, setSelectedPR] = useState(null);
  const [reviewing, setReviewing] = useState(false);
  const [reviewData, setReviewData] = useState({});
  const [activeTab, setActiveTab] = useState("issues");
  const [streamText, setStreamText] = useState("");
  const [showDiff, setShowDiff] = useState(false);
  const streamRef = useRef("");

  const runReview = async (pr) => {
    setSelectedPR(pr);
    setReviewing(true);
    setStreamText("");
    setActiveTab("stream");
    streamRef.current = "";

    const prompt = `You are an elite code reviewer. Analyze this pull request diff and find ALL issues.

For EACH issue found, format it EXACTLY like:
**CRITICAL** [title here]
Description: [explanation]
Line: [line number if applicable]
Category: [Security/Performance/Bug/Code Smell]

**WARNING** [title here]  
Description: [explanation]
Line: [line number if applicable]
Category: [category]

**SUGGESTION** [title here]
Description: [explanation]
Category: [category]

Then at the end, provide:
SUMMARY: [2 sentence overall summary]
SCORE: [0-100 quality score as just a number]

Be thorough. Look for: SQL injection, hardcoded secrets, N+1 queries, missing auth, data leaks, poor error handling, performance issues, logging sensitive data.

PR Title: ${pr.title}
Code Diff:
\n\n${pr.diff}
\n\n`;

    try {
      const response = await fetch(`https://gemini.googleapis.com/v1/models/${GEMINI_MODEL}:predict?key=${GEMINI_API_KEY}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          instances: [{ content: prompt }],
          parameters: { temperature: 0.1, maxOutputTokens: 1000 }
        })
      });

      const json = await response.json();
      const fullText = extractGeminiText(json);
      setStreamText(fullText);

      const issues = parseReviewFromText(fullText);
      const scoreMatch = fullText.match(/SCORE:\s*(\d+)/i);
      const summaryMatch = fullText.match(/SUMMARY:\s*([^\n]+(?:\n[^\n*]+)?)/i);
      const score = scoreMatch ? parseInt(scoreMatch[1]) : Math.max(10, 85 - issues.filter(i => i.severity === 'critical').length * 20 - issues.filter(i => i.severity === 'warning').length * 8);

      setReviewData(prev => ({
        ...prev,
        [pr.id]: { issues, score, summary: summaryMatch?.[1]?.trim() || "Review complete.", raw: fullText }
      }));
      setActiveTab("issues");
    } catch (err) {
      console.error(err);
      setReviewData(prev => ({
        ...prev,
        [selectedPR?.id]: { issues: [], score: 0, summary: "API error. Check console.", raw: "" }
      }));
      setActiveTab("issues");
    } finally {
      setReviewing(false);
    }
  };

  const current = selectedPR ? reviewData[selectedPR.id] : null;
  const critCount = current?.issues?.filter(i => i.severity === 'critical').length || 0;
  const warnCount = current?.issues?.filter(i => i.severity === 'warning').length || 0;
  const suggCount = current?.issues?.filter(i => i.severity === 'suggestion').length || 0;

  return (
    <div style={{
      minHeight: "100vh",
      background: "linear-gradient(180deg, #060810 0%, #0b1221 42%, #111827 100%)",
      color: "#eff6ff",
      fontFamily: "'IBM Plex Mono', 'JetBrains Mono', monospace",
      display: "flex",
      flexDirection: "column",
      overflow: "hidden"
    }}>
      <style>{`
        @import url('https://fonts.googleapis.com/css2?family=IBM+Plex+Mono:wght@300;400;500;600&family=Syne:wght@600;700;800&display=swap');
        * { box-sizing: border-box; }
        body { margin: 0; }
        ::-webkit-scrollbar{width:8px;height:8px}
        ::-webkit-scrollbar-track{background:transparent}
        ::-webkit-scrollbar-thumb{background:rgba(148,163,184,0.28);border-radius:999px}
        .glass-panel { background: rgba(15,23,42,0.88); border: 1px solid rgba(255,255,255,0.08); backdrop-filter: blur(24px); box-shadow: 0 28px 80px rgba(0,0,0,0.3); border-radius: 28px; }
        .pr-card { transition: transform 0.25s ease, background 0.25s ease, border-color 0.25s ease; cursor: pointer; }
        .pr-card:hover { transform: translateX(4px); background: rgba(255,255,255,0.05); border-color: rgba(34,212,123,0.25); }
        .pr-card.active { background: rgba(34,212,123,0.08); border-color: rgba(34,212,123,0.35); }
        .review-btn { transition: transform 0.25s ease, background 0.25s ease; font-weight: 700; }
        .review-btn:hover { transform: translateY(-1px); }
        .tab-btn { transition: background 0.25s ease, color 0.25s ease; border-radius: 999px; }
        .tab-btn.active { background: rgba(34,212,123,0.18); color: #e2e8f0 !important; }
        .issue-card { transition: transform 0.3s ease, box-shadow 0.3s ease; }
        .issue-card:hover { transform: translateY(-2px); box-shadow: 0 24px 50px rgba(0,0,0,0.18); }
        @keyframes pulse { 0%,100%{opacity:1}50%{opacity:0.3} }
        @keyframes fadeIn{from{opacity:0;transform:translateY(10px)}to{opacity:1;transform:translateY(0)}}
        @keyframes spin{to{transform:rotate(360deg)}}
        .fade-in{animation:fadeIn 0.35s ease forwards}
        .blink{animation:pulse 1.4s ease-in-out infinite}
        .spinner{animation:spin 0.8s linear infinite}
      `}</style>

      <header style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "24px 28px", position: "sticky", top: 0, zIndex: 40, backdropFilter: "blur(22px)", background: "rgba(7,11,18,0.88)", borderBottom: "1px solid rgba(255,255,255,0.06)" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
          <div style={{ width: 36, height: 36, borderRadius: 14, background: "linear-gradient(135deg, #22d47b, #0ea5e9)", display: "grid", placeItems: "center", color: "#fff", fontSize: 16, fontWeight: 800 }}>R</div>
          <div>
            <div style={{ fontFamily: "'Syne', sans-serif", fontSize: 18, fontWeight: 800, letterSpacing: "-0.04em" }}>ReviewBot AI</div>
            <div style={{ fontSize: 12, color: "rgba(226,232,240,0.55)", marginTop: 2 }}>Beautiful reviews powered by Gemini</div>
          </div>
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: 16, color: "rgba(226,232,240,0.7)", fontSize: 12 }}>
          <span style={{ padding: "10px 14px", borderRadius: 999, background: "rgba(255,255,255,0.05)", border: "1px solid rgba(255,255,255,0.08)" }}>3 PRs</span>
          <span style={{ padding: "10px 14px", borderRadius: 999, background: "rgba(34,212,123,0.16)", color: "#a7f3d0", border: "1px solid rgba(34,212,123,0.25)" }}>Connected</span>
        </div>
      </header>

      <div style={{ display: "flex", flex: 1, overflow: "hidden", height: "calc(100vh - 56px)" }}>

        <aside style={{ width: 320, display: "flex", flexDirection: "column", gap: 20 }}>
          <div className="glass-panel" style={{ padding: 24 }}>
            <div style={{ fontSize: 11, letterSpacing: "0.16em", textTransform: "uppercase", color: "rgba(226,232,240,0.55)", marginBottom: 12 }}>Review Queue</div>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 18 }}>
              <div>
                <div style={{ fontSize: 18, fontWeight: 800, color: "#f8fafc" }}>3 pending PRs</div>
                <div style={{ marginTop: 8, fontSize: 12, color: "rgba(226,232,240,0.6)", lineHeight: 1.7 }}>Choose a PR to inspect code, run Gemini analysis, and surface prioritized findings.</div>
              </div>
              <div style={{ width: 42, height: 42, borderRadius: 18, background: "rgba(34,212,123,0.18)", display: "grid", placeItems: "center", color: "#22d47b", fontSize: 18, fontWeight: 800 }}>G</div>
            </div>
          </div>

          <div style={{ flex: 1, overflowY: "auto", paddingRight: 4, display: "flex", flexDirection: "column", gap: 14 }}>
            {SAMPLE_PRS.map(pr => {
              const rd = reviewData[pr.id];
              const isActive = selectedPR?.id === pr.id;
              return (
                <div key={pr.id} className={`pr-card${isActive ? ' active' : ''}`} onClick={() => { setSelectedPR(pr); if (rd) setActiveTab("issues"); }} style={{ padding: 20, borderRadius: 24, border: "1px solid rgba(255,255,255,0.08)", background: "rgba(255,255,255,0.03)" }}>
                  <div style={{ display: "flex", justifyContent: "space-between", gap: 12, alignItems: "flex-start" }}>
                    <div style={{ display: "flex", gap: 12, alignItems: "center" }}>
                      <div style={{ width: 44, height: 44, borderRadius: 14, background: `linear-gradient(135deg, hsl(${pr.id * 80}, 70%, 55%), hsl(${pr.id * 80 + 40}, 70%, 45%))`, display: "grid", placeItems: "center", color: "#fff", fontWeight: 800 }}>{pr.avatar}</div>
                      <div>
                        <div style={{ fontSize: 13, fontWeight: 700, color: "#f8fafc" }}>{pr.title}</div>
                        <div style={{ marginTop: 4, fontSize: 11, color: "rgba(226,232,240,0.55)" }}>{pr.branch} · {pr.repo}</div>
                      </div>
                    </div>
                    <div style={{ textAlign: "right", display: "flex", flexDirection: "column", gap: 6 }}>
                      {rd?.issues.filter(i => i.severity === 'critical').length > 0 ? <span style={{ fontSize: 10, color: "#fb7185", fontWeight: 700, letterSpacing: "0.14em" }}>CRITICAL</span> : <span style={{ fontSize: 10, color: "rgba(226,232,240,0.65)" }}>READY</span>}
                      <span style={{ fontSize: 11, color: "rgba(226,232,240,0.55)" }}>{pr.time}</span>
                    </div>
                  </div>
                  <div style={{ display: "flex", gap: 10, marginTop: 16, fontSize: 11, color: "rgba(226,232,240,0.65)" }}>
                    <span style={{ color: "#22d47b" }}>+{pr.additions}</span>
                    <span style={{ color: "#fb7185" }}>-{pr.deletions}</span>
                    <span>{pr.files} files</span>
                  </div>
                  {!rd && (
                    <button className="review-btn" onClick={(e) => { e.stopPropagation(); runReview(pr); }} style={{ marginTop: 16, width: "100%", padding: "12px 0", borderRadius: 16, background: "linear-gradient(135deg, #22d47b, #0ea5e9)", border: "none", color: "#071014", cursor: "pointer" }}>
                      Run review
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        </aside>

        <section style={{ flex: 1, display: "flex", flexDirection: "column", overflow: "hidden" }}>
          {!selectedPR ? (
            <div style={{ flex: 1, display: "grid", placeItems: "center", padding: 40, color: "rgba(255,255,255,0.78)" }}>
              <div style={{ width: "100%", maxWidth: 740, padding: 40, borderRadius: 32, background: "linear-gradient(180deg, rgba(7,11,18,0.95), rgba(7,11,18,0.82))", border: "1px solid rgba(255,255,255,0.08)", boxShadow: "0 40px 120px rgba(0,0,0,0.24)" }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 24, flexWrap: "wrap" }}>
                  <div>
                    <div style={{ fontSize: 12, letterSpacing: "0.2em", textTransform: "uppercase", color: "rgba(226,232,240,0.55)", marginBottom: 14 }}>Gemini Review Studio</div>
                    <div style={{ fontFamily: "'Syne', sans-serif", fontSize: 44, fontWeight: 800, lineHeight: 1.05, color: "#f8fafc" }}>Your PR review experience, reimagined.</div>
                    <div style={{ marginTop: 16, fontSize: 16, color: "rgba(226,232,240,0.75)", maxWidth: 520, lineHeight: 1.8 }}>
                      Select a pull request from the left panel to run a smart code audit, surface high-impact issues, and get a polished review summary instantly.
                    </div>
                  </div>
                  <div style={{ minWidth: 180, display: "grid", gap: 12 }}>
                    <div style={{ padding: 18, borderRadius: 24, background: "rgba(34,212,123,0.14)", color: "#d9f99d", fontWeight: 700, textAlign: "center" }}>AI review confidence</div>
                    <div style={{ padding: 18, borderRadius: 24, background: "rgba(14,165,233,0.14)", color: "#bae6fd", textAlign: "center" }}>Clean, modern code guidance</div>
                  </div>
                </div>
                <div style={{ display: "flex", gap: 16, marginTop: 32, flexWrap: "wrap" }}>
                  <div style={{ flex: 1, minWidth: 220, padding: 20, borderRadius: 20, background: "rgba(255,255,255,0.04)", border: "1px solid rgba(255,255,255,0.06)" }}>
                    <div style={{ fontSize: 10, color: "rgba(226,232,240,0.5)", letterSpacing: "0.15em", marginBottom: 8 }}>WHY IT MATTERS</div>
                    <div style={{ fontSize: 14, color: "rgba(226,232,240,0.75)", lineHeight: 1.7 }}>
                      Keep your team shipping safer code with fewer merge-blocking issues and faster review cycles.
                    </div>
                  </div>
                  <div style={{ flex: 1, minWidth: 220, padding: 20, borderRadius: 20, background: "rgba(255,255,255,0.04)", border: "1px solid rgba(255,255,255,0.06)" }}>
                    <div style={{ fontSize: 10, color: "rgba(226,232,240,0.5)", letterSpacing: "0.15em", marginBottom: 8 }}>GET STARTED</div>
                    <div style={{ fontSize: 14, color: "rgba(226,232,240,0.75)", lineHeight: 1.7 }}>
                      Pick a PR and hit run to see prioritized issue categories, risk assessment, and actionable feedback right away.
                    </div>
                  </div>
                </div>
              </div>
            </div>
          ) : (
            <>
              <div style={{ padding: "24px 28px", borderBottom: "1px solid rgba(255,255,255,0.08)", background: "rgba(7,11,18,0.92)", boxShadow: "inset 0 -1px 0 rgba(255,255,255,0.04)" }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 20, flexWrap: "wrap" }}>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontSize: 11, color: "rgba(226,232,240,0.55)", letterSpacing: "0.16em", textTransform: "uppercase", marginBottom: 10 }}>#{selectedPR.id} · {selectedPR.repo} · {selectedPR.branch}</div>
                    <div style={{ fontFamily: "'Syne', sans-serif", fontSize: 26, fontWeight: 800, color: "#f8fafc", lineHeight: 1.1 }}>{selectedPR.title}</div>
                    <div style={{ marginTop: 8, fontSize: 13, color: "rgba(226,232,240,0.72)", maxWidth: 640, lineHeight: 1.8 }}>Smart analysis for the selected PR with Gemini-powered issue detection, performance checks, and security guidance.</div>
                  </div>
                  <div style={{ display: "flex", gap: 10, flexWrap: "wrap", alignItems: "center" }}>
                    <button onClick={() => setShowDiff(!showDiff)} style={{ padding: "10px 18px", borderRadius: 16, border: "1px solid rgba(255,255,255,0.12)", background: "rgba(255,255,255,0.04)", color: "rgba(226,232,240,0.75)", fontSize: 12, cursor: "pointer" }}>
                      {showDiff ? "Hide diff" : "View diff"}
                    </button>
                    {!reviewing && (
                      <button className="review-btn" onClick={() => runReview(selectedPR)} style={{ padding: "12px 24px", borderRadius: 18, background: "linear-gradient(135deg, #22d47b, #0ea5e9)", border: "none", color: "#071014", fontSize: 12, fontWeight: 700, cursor: "pointer" }}>
                        ⚡ {current ? "Re-run review" : "Run AI review"}
                      </button>
                    )}
                    {reviewing && (
                      <div style={{ display: "flex", alignItems: "center", gap: 10, color: "#22d47b", fontSize: 12 }}>
                        <div className="spinner" style={{ width: 16, height: 16, border: "2px solid rgba(34,212,123,0.25)", borderTopColor: "#22d47b", borderRadius: "50%" }}/>
                        Analyzing with Gemini...
                      </div>
                    )}
                  </div>
                </div>

                {current && (
                  <div className="fade-in" style={{ display: "flex", gap: 16, marginTop: 16, flexWrap: "wrap" }}>
                    {[
                      { label: "QUALITY SCORE", value: <ScoreRing score={current.score} size={52}/>, wide: true },
                      { label: "CRITICAL", value: critCount, color: "#ff3b3b" },
                      { label: "WARNINGS", value: warnCount, color: "#ffb830" },
                      { label: "SUGGESTIONS", value: suggCount, color: "#3b9eff" },
                      { label: "TOTAL ISSUES", value: current.issues.length, color: "#e2e8f0" },
                    ].map((s, i) => (
                      <div key={i} style={{ background: "rgba(255,255,255,0.03)", border: "1px solid rgba(255,255,255,0.07)", borderRadius: 10, padding: s.wide ? "8px 14px" : "10px 18px", display: "flex", flexDirection: "column", alignItems: s.wide ? "center" : "flex-start", gap: 2 }}>
                        <div style={{ fontSize: 9, color: "rgba(255,255,255,0.3)", letterSpacing: "0.12em" }}>{s.label}</div>
                        {s.wide ? s.value : <div style={{ fontSize: 22, fontFamily: "'Syne', sans-serif", fontWeight: 800, color: s.color || "#e2e8f0" }}>{s.value}</div>}
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {showDiff && (
                <div style={{ padding: "0 24px", borderBottom: "1px solid rgba(255,255,255,0.07)", maxHeight: 200, overflowY: "auto", background: "rgba(0,0,0,0.3)" }}>
                  <pre style={{ fontSize: 11, lineHeight: 1.7, color: "rgba(255,255,255,0.7)", margin: 0, padding: "12px 0", whiteSpace: "pre-wrap" }}>
                    {selectedPR.diff.split('\n').map((line, i) => {
                      const color = line.startsWith('+') ? '#22d47b' : line.startsWith('-') ? '#ff3b3b' : line.startsWith('//') ? '#888' : 'rgba(255,255,255,0.7)';
                      return <span key={i} style={{ color, display: "block" }}><span style={{ color: "rgba(255,255,255,0.2)", userSelect: "none", marginRight: 12, minWidth: 28, display: "inline-block", textAlign: "right" }}>{i + 1}</span>{line}</span>;
                    })}
                  </pre>
                </div>
              )}

              <div style={{ display: "flex", borderBottom: "1px solid rgba(255,255,255,0.07)", padding: "0 24px" }}>
                {["issues", "stream", "summary"].map(tab => (
                  <button key={tab} className={`tab-btn${activeTab === tab ? ' active' : ''}`}
                    onClick={() => setActiveTab(tab)}
                    style={{ padding: "12px 18px", background: "transparent", border: "none", borderBottom: "2px solid transparent", color: activeTab === tab ? "#22d47b" : "rgba(255,255,255,0.35)", fontSize: 11, cursor: "pointer", fontFamily: "inherit", letterSpacing: "0.1em", textTransform: "uppercase" }}>
                    {tab}{tab === "issues" && current ? ` (${current.issues.length})` : ""}
                  </button>
                ))}
              </div>

              <div style={{ flex: 1, overflowY: "auto", padding: "20px 24px" }}>
                {activeTab === "stream" && (
                  <div>
                    <div style={{ fontSize: 10, color: "rgba(255,255,255,0.3)", letterSpacing: "0.1em", marginBottom: 12 }}>
                      {reviewing ? <span className="blink">● CLAUDE IS ANALYZING YOUR CODE...</span> : "● ANALYSIS COMPLETE"}
                    </div>
                    <pre style={{ fontSize: 11, lineHeight: 1.8, color: "rgba(255,255,255,0.65)", whiteSpace: "pre-wrap", background: "rgba(0,0,0,0.3)", padding: 16, borderRadius: 10, border: "1px solid rgba(255,255,255,0.06)", minHeight: 200 }}>
                      {streamText || (reviewing ? "" : "Run a review to see raw AI output here.")}
                      {reviewing && <span className="blink" style={{ color: "#22d47b" }}>█</span>}
                    </pre>
                  </div>
                )}

                {activeTab === "issues" && (
                  <div>
                    {!current && !reviewing && (
                      <div style={{ textAlign: "center", padding: "60px 20px", color: "rgba(255,255,255,0.25)" }}>
                        <div style={{ fontSize: 32, marginBottom: 12 }}>⚡</div>
                        <div>Click "RUN AI REVIEW" to analyze this PR</div>
                      </div>
                    )}
                    {reviewing && (
                      <div style={{ textAlign: "center", padding: "60px 20px", color: "#22d47b" }}>
                        <div className="spinner" style={{ width: 36, height: 36, border: "3px solid rgba(34,212,123,0.2)", borderTopColor: "#22d47b", borderRadius: "50%", margin: "0 auto 16px" }}/>
                        <div style={{ fontSize: 13 }}>Claude is reviewing your code...</div>
                        <div style={{ fontSize: 11, color: "rgba(255,255,255,0.3)", marginTop: 6 }}>Checking security, performance & code quality</div>
                      </div>
                    )}
                    {current && !reviewing && (
                      <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                        {current.issues.length === 0 && (
                          <div style={{ textAlign: "center", padding: 40, color: "#22d47b" }}>
                            <div style={{ fontSize: 32 }}>✓</div>
                            <div style={{ marginTop: 8 }}>No issues detected — clean code!</div>
                          </div>
                        )}
                        {['critical', 'warning', 'suggestion', 'info'].map(sev =>
                          current.issues.filter(i => i.severity === sev).map((issue, idx) => {
                            const cfg = SEVERITY_CONFIG[sev] || SEVERITY_CONFIG.info;
                            return (
                              <div key={`${sev}-${idx}`} className="issue-card fade-in"
                                style={{ background: cfg.bg, border: `1px solid ${cfg.border}`, borderRadius: 10, padding: "14px 16px", borderLeft: `3px solid ${cfg.dot}` }}>
                                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 12 }}>
                                  <div style={{ flex: 1 }}>
                                    <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 6, flexWrap: "wrap" }}>
                                      <span style={{ background: cfg.bg, color: cfg.color, fontSize: 9, padding: "3px 8px", borderRadius: 4, border: `1px solid ${cfg.border}`, letterSpacing: "0.1em", fontWeight: 600 }}>{cfg.label}</span>
                                      {issue.category && <span style={{ fontSize: 9, color: "rgba(255,255,255,0.3)", border: "1px solid rgba(255,255,255,0.1)", padding: "2px 7px", borderRadius: 4 }}>{issue.category.toUpperCase()}</span>}
                                      {issue.line && <span style={{ fontSize: 9, color: "rgba(255,255,255,0.3)" }}>Line {issue.line}</span>}
                                    </div>
                                    <div style={{ fontSize: 13, fontWeight: 500, color: "#f0f4f8", marginBottom: 6 }}>{issue.title}</div>
                                    {issue.description && <div style={{ fontSize: 11, color: "rgba(255,255,255,0.55)", lineHeight: 1.6 }}>{issue.description}</div>}
                                  </div>
                                </div>
                              </div>
                            );
                          })
                        )}
                      </div>
                    )}
                  </div>
                )}

                {activeTab === "summary" && (
                  <div>
                    {current ? (
                      <div className="fade-in">
                        <div style={{ display: "flex", alignItems: "center", gap: 20, marginBottom: 24 }}>
                          <ScoreRing score={current.score} size={90}/>
                          <div>
                            <div style={{ fontFamily: "'Syne', sans-serif", fontSize: 20, fontWeight: 800, color: current.score >= 80 ? "#22d47b" : current.score >= 60 ? "#ffb830" : "#ff3b3b" }}>
                              {current.score >= 80 ? "Looks Good" : current.score >= 60 ? "Needs Attention" : "Critical Issues Found"}
                            </div>
                            <div style={{ fontSize: 12, color: "rgba(255,255,255,0.5)", marginTop: 4, maxWidth: 400 }}>{current.summary}</div>
                          </div>
                        </div>
                        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 12, marginBottom: 20 }}>
                          {[
                            { label: "Critical Issues", count: critCount, color: "#ff3b3b", desc: "Must fix before merge" },
                            { label: "Warnings", count: warnCount, color: "#ffb830", desc: "Should address soon" },
                            { label: "Suggestions", count: suggCount, color: "#3b9eff", desc: "Optional improvements" },
                          ].map((s, i) => (
                            <div key={i} style={{ background: "rgba(255,255,255,0.03)", border: "1px solid rgba(255,255,255,0.07)", borderRadius: 10, padding: 16 }}>
                              <div style={{ fontSize: 28, fontFamily: "'Syne', sans-serif", fontWeight: 800, color: s.color }}>{s.count}</div>
                              <div style={{ fontSize: 12, color: "#e2e8f0", marginBottom: 2 }}>{s.label}</div>
                              <div style={{ fontSize: 10, color: "rgba(255,255,255,0.35)" }}>{s.desc}</div>
                            </div>
                          ))}
                        </div>
                        <div style={{ background: "rgba(0,0,0,0.3)", border: "1px solid rgba(255,255,255,0.07)", borderRadius: 10, padding: 16 }}>
                          <div style={{ fontSize: 10, color: "rgba(255,255,255,0.3)", letterSpacing: "0.1em", marginBottom: 10 }}>RECOMMENDATION</div>
                          <div style={{ fontSize: 13, color: "#e2e8f0", lineHeight: 1.7 }}>
                            {critCount > 0 ? `❌ Do NOT merge — ${critCount} critical issue${critCount > 1 ? 's' : ''} must be resolved first. These could expose your users to serious security or data risks.` :
                              warnCount > 0 ? `⚠️ Review before merging — ${warnCount} warning${warnCount > 1 ? 's' : ''} detected that could cause issues in production.` :
                              "✅ This PR looks good to merge. Minor suggestions noted above for future improvement."}
                          </div>
                        </div>
                      </div>
                    ) : (
                      <div style={{ textAlign: "center", padding: 60, color: "rgba(255,255,255,0.25)" }}>Run AI review first</div>
                    )}
                  </div>
                )}
              </div>
            </>
          )}
        </section>
      </div>
    </div>
  );
}
