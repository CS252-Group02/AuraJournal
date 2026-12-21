import React, { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";

const ASSETS = {
  coffee: "/landing/coffee.webp",
  street: "/landing/street.webp",
  desk: "/landing/desk.webp",
  park: "/landing/park.webp",
};

const TABS = [
  { key: "today", label: "Today", bg: "#dce8dd", border: "#c7d8c9", left: "Today · Dec 21", right: "p. 49" },
  { key: "journal", label: "Journal", bg: "#f3e8c8", border: "#e0d0a5", left: "Archive · 42 pages", right: "Search & Filter" },
  { key: "journey", label: "Journey", bg: "#f4dfda", border: "#dfbeb6", left: "Journey · Dec 2026", right: "Streaks" },
  { key: "pixels", label: "Pixels", bg: "#e7e1f0", border: "#d1c7e0", left: "Weekly Recap", right: "Moments in Pixels" },
  { key: "chat", label: "Chat", bg: "#dde6f0", border: "#c2d0e0", left: "Reflection Chat", right: "EN · VI" },
];

const KEEPSAKES = [
  {
    day: "Mon · Dec 15",
    title: "Rainy balcony coffee",
    cat: "Personal",
    img: ASSETS.coffee,
    tilt: "-1.5deg",
    note: "Slowing down before the first screen set a calmer tone for the day.",
  },
  {
    day: "Wed · Dec 17",
    title: "Sunset walk home",
    cat: "Habits",
    img: ASSETS.street,
    tilt: "1.2deg",
    note: "Leaving your phone in your coat made the walk feel twice as restorative.",
  },
  {
    day: "Fri · Dec 19",
    title: "Late desk lamp",
    cat: "Study",
    img: ASSETS.desk,
    tilt: "-1deg",
    note: "Wrapping up at a tidy desk gave you clean closure before the weekend.",
  },
  {
    day: "Sun · Dec 21",
    title: "Park bench before dusk",
    cat: "Personal",
    img: ASSETS.park,
    tilt: "1.5deg",
    note: "Twenty unscheduled minutes under the trees remains your quietest reset.",
  },
];

const HEAT_LEVELS = [0, 1, 0, 2, 3, 0, 1, 4, 1, 2, 0, 3, 1, 0, 2, 1, 2, 1, 2, 3, 1];
const HEAT_SHADES = ["#f5f3ec", "#e2ebe4", "#cfe0d2", "#b5cfba", "#8eb497"];
const VOICE_DEMO_LINE = "“Walked home right before sunset. Left my phone in my coat for an entire hour.”";
const INITIAL_BARS = Array.from({ length: 26 }, (_, i) => 10 + Math.round(Math.sin(i * 0.55) * 10 + 12));

function BookIcon() {
  return (
    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M2 3h6a4 4 0 0 1 4 4v14a3 3 0 0 0-3-3H2z" />
      <path d="M22 3h-6a4 4 0 0 0-4 4v14a3 3 0 0 1 3-3h7z" />
    </svg>
  );
}

function ArrowRightIcon() {
  return (
    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M5 12h14" />
      <path d="m12 5 7 7-7 7" />
    </svg>
  );
}

function SparklesIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="m12 3-1.9 5.8a2 2 0 0 1-1.3 1.3L3 12l5.8 1.9a2 2 0 0 1 1.3 1.3L12 21l1.9-5.8a2 2 0 0 1 1.3-1.3L21 12l-5.8-1.9a2 2 0 0 1-1.3-1.3Z" />
    </svg>
  );
}

function MicIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3Z" />
      <path d="M19 10v2a7 7 0 0 1-14 0v-2" />
      <line x1="12" x2="12" y1="19" y2="22" />
    </svg>
  );
}

export default function LandingPage() {
  const [activeTab, setActiveTab] = useState("today");
  const [paperText, setPaperText] = useState(
    "Rain tapped on the window all morning. Made slow coffee before opening my laptop and finished two chapters in quiet."
  );
  const [reviewMeta, setReviewMeta] = useState({ category: "Personal", title: "" });

  const [speaking, setSpeaking] = useState(false);
  const [voiceOutput, setVoiceOutput] = useState(VOICE_DEMO_LINE);
  const [bars, setBars] = useState(INITIAL_BARS);
  const voiceTimerRef = useRef(null);

  const [selectedKeepsake, setSelectedKeepsake] = useState(0);
  const [selectedDay, setSelectedDay] = useState(19);

  useEffect(() => {
    return () => {
      if (voiceTimerRef.current) clearInterval(voiceTimerRef.current);
    };
  }, []);

  const currentTab = TABS.find((t) => t.key === activeTab) || TABS[0];
  const currentKeepsake = KEEPSAKES[selectedKeepsake];

  function appendPrompt(promptText) {
    setPaperText((prev) => (prev.trim() ? `${prev}\n${promptText}` : promptText));
  }

  function runSmartReview() {
    const lower = paperText.toLowerCase();
    if (lower.includes("study") || lower.includes("chapter")) {
      setReviewMeta({ category: "Study", title: "“Quiet chapters & morning rain”" });
    } else if (lower.includes("work") || lower.includes("laptop")) {
      setReviewMeta({ category: "Work", title: "“Calm focus before the screen”" });
    } else {
      setReviewMeta({ category: "Personal", title: "“Slow coffee & rainy quiet”" });
    }
  }

  function toggleVoiceSimulation() {
    if (speaking) {
      clearInterval(voiceTimerRef.current);
      setSpeaking(false);
      setBars(INITIAL_BARS);
      return;
    }

    setSpeaking(true);
    const words = VOICE_DEMO_LINE.split(" ");
    let idx = 0;
    setVoiceOutput("");

    voiceTimerRef.current = setInterval(() => {
      idx += 1;
      setVoiceOutput(words.slice(0, idx).join(" "));
      setBars(INITIAL_BARS.map(() => 8 + Math.floor(Math.random() * 46)));

      if (idx >= words.length) {
        clearInterval(voiceTimerRef.current);
        setSpeaking(false);
        setBars(INITIAL_BARS);
      }
    }, 170);
  }

  return (
    <div className="aj-landing" id="top">
      {/* Minimal Sticky Nav */}
      <header className="aj-nav">
        <div className="aj-nav-inner">
          <a href="#top" className="aj-brand">
            <span className="aj-brand-mark">
              <BookIcon />
            </span>
            <span className="aj-editorial aj-brand-name">AuraJournal</span>
          </a>

          <nav className="aj-nav-links" aria-label="Landing sections">
            <a href="#capture">Write &amp; Voice</a>
            <a href="#pixels">Pixels</a>
            <a href="#journey">Journey</a>
          </nav>

          <div className="aj-nav-actions">
            <Link to="/login" className="aj-lp-btn aj-lp-btn-sm aj-lp-btn-ghost">
              Log in
            </Link>
            <Link to="/register" className="aj-lp-btn aj-lp-btn-sm aj-lp-btn-primary">
              Open your book
            </Link>
          </div>
        </div>
      </header>

      <main>
        {/* HERO */}
        <section className="aj-hero">
          <div className="aj-hero-head">
            <h1 className="aj-editorial aj-hero-title">
              Keep your days,
              <br />
              <em>in paper.</em>
            </h1>
            <p className="aj-hero-sub">
              A calm open-book journal to write, speak, and look back on your days.
            </p>
            <div className="aj-hero-cta">
              <Link to="/register" className="aj-lp-btn aj-lp-btn-md aj-lp-btn-primary">
                <span>Start page one</span>
                <ArrowRightIcon />
              </Link>
              <a href="#capture" className="aj-lp-btn aj-lp-btn-md aj-lp-btn-outline">
                Try the studio
              </a>
            </div>
          </div>

          {/* Interactive Open Book */}
          <div className="aj-book-stage">
            <div className="aj-linen-cover">
              <div className="aj-paper-block">
                <div className="aj-folio aj-mono">
                  <div className="aj-folio-cell">
                    <span>{currentTab.left}</span>
                  </div>
                  <div className="aj-folio-cell">
                    <span style={{ color: "#46735c" }}>Turn a tab →</span>
                    <span>{currentTab.right}</span>
                  </div>
                </div>

                <div className="aj-spread" key={activeTab}>
                  {activeTab === "today" && (
                    <>
                      <div className="aj-lp-page">
                        <p className="aj-mono" style={{ fontSize: 10, textTransform: "uppercase", letterSpacing: "0.14em", color: "#66756d", margin: 0 }}>
                          Monday
                        </p>
                        <p className="aj-editorial" style={{ fontSize: "3.75rem", fontWeight: 300, margin: "0.25rem 0 0" }}>
                          21
                        </p>
                        <p className="aj-editorial" style={{ fontSize: "1.12rem", fontStyle: "italic", color: "#465950", marginTop: "1.25rem", lineHeight: 1.4 }}>
                          “Notice one small thing that felt lighter than yesterday.”
                        </p>
                        <div style={{ display: "flex", gap: "0.5rem", marginTop: "1.5rem" }}>
                          <span style={{ borderRadius: 999, background: "#46735c", color: "#fffdf8", padding: "0.4rem 1rem", fontSize: 12, fontWeight: 500 }}>Write</span>
                          <span style={{ borderRadius: 999, border: "1px solid #d6dad0", padding: "0.4rem 1rem", fontSize: 12 }}>Record</span>
                        </div>
                      </div>
                      <div className="aj-lp-page">
                        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", fontSize: 12, color: "#66756d" }}>
                          <span>Recent pages</span>
                          <span style={{ borderRadius: 999, background: "#e2ebe4", color: "#315945", padding: "0.15rem 0.65rem", fontWeight: 500 }}>6-day streak</span>
                        </div>
                        <div style={{ display: "flex", flexDirection: "column", gap: "0.75rem", marginTop: "1rem" }}>
                          <div style={{ display: "flex", alignItems: "center", gap: "0.75rem", borderRadius: 12, border: "1px solid #ece9df", background: "#fcfaf4", padding: "0.6rem" }}>
                            <img src={ASSETS.park} alt="Park bench" className="aj-pixel-art" style={{ width: 48, height: 48, borderRadius: 8, objectFit: "cover" }} />
                            <div>
                              <p style={{ margin: 0, fontSize: 12, fontWeight: 600 }}>Park bench before dusk</p>
                              <p style={{ margin: "2px 0 0", fontSize: 11, color: "#66756d" }}>Sun · Personal</p>
                            </div>
                          </div>
                          <div style={{ display: "flex", alignItems: "center", gap: "0.75rem", borderRadius: 12, border: "1px solid #ece9df", background: "#fcfaf4", padding: "0.6rem" }}>
                            <img src={ASSETS.desk} alt="Study desk" className="aj-pixel-art" style={{ width: 48, height: 48, borderRadius: 8, objectFit: "cover" }} />
                            <div>
                              <p style={{ margin: 0, fontSize: 12, fontWeight: 600 }}>Late desk lamp</p>
                              <p style={{ margin: "2px 0 0", fontSize: 11, color: "#66756d" }}>Fri · Study</p>
                            </div>
                          </div>
                        </div>
                      </div>
                    </>
                  )}

                  {activeTab === "journal" && (
                    <>
                      <div className="aj-lp-page">
                        <div style={{ borderRadius: 8, border: "1px solid #e3e1d6", background: "#fcfaf4", padding: "0.5rem 0.75rem", fontSize: 12, color: "#66756d" }}>
                          Search pages...
                        </div>
                        <div style={{ display: "flex", flexWrap: "wrap", gap: "0.4rem", marginTop: "1rem", fontSize: 11 }}>
                          <span style={{ borderRadius: 999, background: "#e2ebe4", padding: "0.25rem 0.65rem", fontWeight: 500 }}>All 42</span>
                          <span style={{ borderRadius: 999, border: "1px solid #e3e1d6", padding: "0.25rem 0.65rem", color: "#66756d" }}>Personal</span>
                          <span style={{ borderRadius: 999, border: "1px solid #e3e1d6", padding: "0.25rem 0.65rem", color: "#66756d" }}>Study</span>
                          <span style={{ borderRadius: 999, border: "1px solid #e3e1d6", padding: "0.25rem 0.65rem", color: "#66756d" }}>Habits</span>
                        </div>
                      </div>
                      <div className="aj-lp-page" style={{ display: "flex", flexDirection: "column", gap: "0.75rem" }}>
                        <div style={{ display: "flex", alignItems: "center", gap: "0.75rem", borderRadius: 12, border: "1px solid #ece9df", padding: "0.6rem" }}>
                          <img src={ASSETS.coffee} alt="Coffee" className="aj-pixel-art" style={{ width: 48, height: 48, borderRadius: 8, objectFit: "cover" }} />
                          <div>
                            <p style={{ margin: 0, fontSize: 12, fontWeight: 600 }}>Rainy balcony coffee</p>
                            <p style={{ margin: "2px 0 0", fontSize: 11, color: "#66756d" }}>Dec 15 · 1 min read</p>
                          </div>
                        </div>
                        <div style={{ display: "flex", alignItems: "center", gap: "0.75rem", borderRadius: 12, border: "1px solid #ece9df", padding: "0.6rem" }}>
                          <img src={ASSETS.street} alt="Street" className="aj-pixel-art" style={{ width: 48, height: 48, borderRadius: 8, objectFit: "cover" }} />
                          <div>
                            <p style={{ margin: 0, fontSize: 12, fontWeight: 600 }}>Sunset walk home</p>
                            <p style={{ margin: "2px 0 0", fontSize: 11, color: "#66756d" }}>Dec 17 · AI reflection</p>
                          </div>
                        </div>
                      </div>
                    </>
                  )}

                  {activeTab === "journey" && (
                    <>
                      <div className="aj-lp-page">
                        <div style={{ display: "grid", gridTemplateColumns: "repeat(7, 1fr)", gap: 6, textAlign: "center", fontSize: 10 }} className="aj-mono">
                          {HEAT_LEVELS.slice(0, 14).map((lvl, i) => (
                            <span key={i} style={{ borderRadius: 6, padding: "8px 0", background: HEAT_SHADES[lvl], color: lvl === 4 ? "#fff" : "#1e2d27" }}>
                              {i + 1}
                            </span>
                          ))}
                        </div>
                      </div>
                      <div className="aj-lp-page" style={{ display: "flex", flexDirection: "column", justifyContent: "center" }}>
                        <p className="aj-editorial" style={{ fontSize: "2.4rem", fontWeight: 300, margin: 0 }}>
                          19 <span style={{ fontSize: "1rem", color: "#66756d" }}>days longest</span>
                        </p>
                        <p style={{ marginTop: "0.5rem", fontSize: 12, color: "#66756d" }}>42 total entries · 31 days journaled</p>
                      </div>
                    </>
                  )}

                  {activeTab === "pixels" && (
                    <>
                      <div className="aj-lp-page" style={{ display: "flex", flexDirection: "column", justifyContent: "center" }}>
                        <span style={{ width: "fit-content", borderRadius: 999, background: "#e7e1f0", color: "#3d2f54", padding: "0.2rem 0.65rem", fontSize: 11, fontWeight: 500 }}>
                          2 questions for you
                        </span>
                        <p className="aj-editorial" style={{ fontSize: "1.15rem", marginTop: "0.8rem", lineHeight: 1.4 }}>
                          “What protected your calmest morning this week?”
                        </p>
                      </div>
                      <div className="aj-lp-page" style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
                        <img src={ASSETS.coffee} alt="Mon" className="aj-pixel-art" style={{ width: "100%", aspectRatio: "1/1", borderRadius: 8, objectFit: "cover" }} />
                        <img src={ASSETS.street} alt="Wed" className="aj-pixel-art" style={{ width: "100%", aspectRatio: "1/1", borderRadius: 8, objectFit: "cover" }} />
                        <img src={ASSETS.desk} alt="Fri" className="aj-pixel-art" style={{ width: "100%", aspectRatio: "1/1", borderRadius: 8, objectFit: "cover" }} />
                        <img src={ASSETS.park} alt="Sun" className="aj-pixel-art" style={{ width: "100%", aspectRatio: "1/1", borderRadius: 8, objectFit: "cover" }} />
                      </div>
                    </>
                  )}

                  {activeTab === "chat" && (
                    <>
                      <div className="aj-lp-page" style={{ display: "flex", flexDirection: "column", justifyContent: "center" }}>
                        <div style={{ borderRadius: "16px 16px 4px 16px", background: "#46735c", color: "#fffdf8", padding: "0.65rem 0.9rem", fontSize: 12 }}>
                          When did I feel most rested?
                        </div>
                      </div>
                      <div className="aj-lp-page" style={{ display: "flex", flexDirection: "column", justifyContent: "center" }}>
                        <p style={{ margin: 0, fontSize: 12, lineHeight: 1.6 }}>
                          Slow rainy coffee on Dec 15 and sitting on the park bench before dusk on Dec 21.
                        </p>
                        <div style={{ display: "flex", gap: 6, marginTop: "0.75rem" }}>
                          <span style={{ borderRadius: 999, background: "#e2ebe4", color: "#315945", padding: "0.2rem 0.6rem", fontSize: 10, fontWeight: 500 }}>Dec 15 ↗</span>
                          <span style={{ borderRadius: 999, background: "#e2ebe4", color: "#315945", padding: "0.2rem 0.6rem", fontSize: 10, fontWeight: 500 }}>Dec 21 ↗</span>
                        </div>
                      </div>
                    </>
                  )}
                </div>
              </div>
              <div className="aj-silk-ribbon" aria-hidden="true" />
            </div>

            {/* Physical Index Tabs */}
            <div className="aj-tabs" role="tablist" aria-label="Open book sections">
              {TABS.map((t) => (
                <button
                  key={t.key}
                  type="button"
                  role="tab"
                  aria-selected={activeTab === t.key}
                  onClick={() => setActiveTab(t.key)}
                  className={`aj-tab ${activeTab === t.key ? "is-active" : ""}`}
                  style={{ background: t.bg, border: `1px solid ${t.border}` }}
                >
                  {t.label}
                </button>
              ))}
            </div>
          </div>
        </section>

        {/* CAPTURE STUDIO */}
        <section id="capture" className="aj-section">
          <div className="aj-container">
            <h2 className="aj-editorial aj-h2">Type on ruled paper, or just talk.</h2>

            <div className="aj-capture-grid">
              {/* Ruled Paper */}
              <div className="aj-card">
                <div>
                  <div className="aj-prompt-row">
                    <button type="button" className="aj-prompt-pill" onClick={() => appendPrompt("What surprised you today? ")}>
                      + What surprised you?
                    </button>
                    <button type="button" className="aj-prompt-pill" onClick={() => appendPrompt("Who made today easier? ")}>
                      + Who made today easier?
                    </button>
                  </div>
                  <textarea
                    rows={4}
                    maxLength={5000}
                    value={paperText}
                    onChange={(e) => setPaperText(e.target.value)}
                    className="aj-editorial aj-ruled-textarea"
                    aria-label="Try writing a journal entry"
                  />
                </div>

                <div style={{ marginTop: "1.5rem", paddingTop: "1rem", borderTop: "1px solid var(--lp-line)", display: "flex", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: "0.75rem" }}>
                  <div style={{ display: "flex", alignItems: "center", gap: "0.5rem", fontSize: 12 }}>
                    <span style={{ borderRadius: 999, background: "#e2ebe4", padding: "0.25rem 0.75rem", fontWeight: 500 }}>
                      {reviewMeta.category}
                    </span>
                    {reviewMeta.title && (
                      <span className="aj-editorial" style={{ fontSize: "0.95rem", fontStyle: "italic", color: "var(--lp-accent)" }}>
                        {reviewMeta.title}
                      </span>
                    )}
                  </div>
                  <button type="button" onClick={runSmartReview} className="aj-lp-btn aj-lp-btn-ink">
                    <SparklesIcon />
                    <span>Smart review</span>
                  </button>
                </div>
              </div>

              {/* Dark Forest Voice Capsule */}
              <div className="aj-voice-card">
                <div>
                  <span className="aj-mono" style={{ display: "inline-flex", alignItems: "center", gap: 8, fontSize: 11, textTransform: "uppercase", letterSpacing: "0.08em", color: "#9ecbb2" }}>
                    <span style={{ width: 8, height: 8, borderRadius: "50%", background: speaking ? "#e07a68" : "#6ba385" }} />
                    <span>{speaking ? "Listening..." : "Voice"}</span>
                  </span>

                  <div className="aj-waveform" aria-hidden="true">
                    {bars.map((h, i) => (
                      <span key={i} className="aj-wave-bar" style={{ height: `${h}px` }} />
                    ))}
                  </div>

                  <p className="aj-editorial" style={{ fontSize: "1.3rem", lineHeight: 1.38, margin: 0 }}>
                    {voiceOutput}
                  </p>
                </div>

                <div style={{ marginTop: "1.75rem", paddingTop: "1rem", borderTop: "1px solid rgba(255,255,255,0.1)", display: "flex", justifyContent: "flex-end" }}>
                  <button
                    type="button"
                    onClick={toggleVoiceSimulation}
                    className="aj-lp-btn"
                    style={{ background: "#4f8469", color: "#fff", padding: "0.5rem 1rem", fontSize: 12 }}
                  >
                    <MicIcon />
                    <span>{speaking ? "Stop" : "Simulate voice"}</span>
                  </button>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* MOMENTS IN PIXELS */}
        <section id="pixels" className="aj-section aj-section-alt">
          <div className="aj-container">
            <h2 className="aj-editorial aj-h2">Your week, painted in 256×256.</h2>

            <div className="aj-pixel-grid">
              {KEEPSAKES.map((k, idx) => (
                <button
                  key={k.day}
                  type="button"
                  onClick={() => setSelectedKeepsake(idx)}
                  className={`aj-keepsake ${selectedKeepsake === idx ? "is-selected" : ""}`}
                  style={{ transform: `rotate(${k.tilt})` }}
                >
                  <img src={k.img} alt={k.title} className="aj-pixel-art" />
                  <div style={{ marginTop: "0.75rem", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                    <span className="aj-mono" style={{ fontSize: 10, color: "var(--lp-muted)" }}>{k.day}</span>
                    <span style={{ fontSize: 11, fontWeight: 500 }}>{k.cat}</span>
                  </div>
                </button>
              ))}
            </div>

            <div className="aj-whisper">
              <div>
                <p className="aj-editorial" style={{ fontSize: "1.3rem", margin: 0 }}>{currentKeepsake.title}</p>
                <p style={{ margin: "0.25rem 0 0", fontSize: "0.88rem", color: "var(--lp-muted)" }}>{currentKeepsake.note}</p>
              </div>
              <span className="aj-mono" style={{ fontSize: 10, textTransform: "uppercase", letterSpacing: "0.08em", color: "var(--lp-muted)" }}>
                AI Reflection
              </span>
            </div>
          </div>
        </section>

        {/* QUIET STREAKS */}
        <section id="journey" className="aj-section">
          <div className="aj-container-narrow">
            <h2 className="aj-editorial aj-h2" style={{ textAlign: "center", marginBottom: "2rem" }}>
              Quiet streaks.
            </h2>

            <div className="aj-card">
              <div style={{ display: "flex", alignItems: "baseline", justifyContent: "space-between", gap: "1rem" }}>
                <div>
                  <p className="aj-editorial" style={{ fontSize: "2.4rem", margin: 0 }}>
                    19 <span style={{ fontSize: "1.1rem", color: "var(--lp-muted)" }}>days</span>
                  </p>
                  <p style={{ margin: "2px 0 0", fontSize: 12, color: "var(--lp-muted)" }}>Longest streak · Dec 2026</p>
                </div>
                <span className="aj-mono" style={{ borderRadius: 999, background: "var(--lp-accent-soft)", padding: "0.3rem 0.75rem", fontSize: 11 }}>
                  Dec {selectedDay} · {HEAT_LEVELS[selectedDay - 1]} {HEAT_LEVELS[selectedDay - 1] === 1 ? "page" : "pages"}
                </span>
              </div>

              <div className="aj-heat-grid">
                {HEAT_LEVELS.map((lvl, idx) => {
                  const day = idx + 1;
                  return (
                    <button
                      key={day}
                      type="button"
                      onClick={() => setSelectedDay(day)}
                      className={`aj-heat-cell aj-mono ${selectedDay === day ? "is-selected" : ""}`}
                      style={{ background: HEAT_SHADES[lvl], color: lvl === 4 ? "#fff" : "#1e2d27" }}
                    >
                      {day}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        </section>

        {/* CLOSING BOOKPLATE */}
        <section className="aj-closing">
          <h2 className="aj-editorial" style={{ fontSize: "clamp(2.5rem, 5vw, 3.75rem)", fontWeight: 400, margin: 0 }}>
            Turn to page one.
          </h2>
          <div className="aj-hero-cta">
            <Link to="/register" className="aj-lp-btn aj-lp-btn-md aj-lp-btn-primary">
              Create account
            </Link>
            <Link to="/login" className="aj-lp-btn aj-lp-btn-md aj-lp-btn-outline">
              Log in
            </Link>
          </div>
        </section>
      </main>

      <footer className="aj-footer">
        <div className="aj-footer-inner">
          <span className="aj-editorial" style={{ fontSize: "0.95rem", color: "var(--lp-ink)" }}>AuraJournal</span>
          <div className="aj-footer-links">
            <Link to="/privacy">Privacy</Link>
            <Link to="/terms">Terms</Link>
            <Link to="/cookies">Cookies</Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
