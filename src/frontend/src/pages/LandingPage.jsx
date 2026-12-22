import React, { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { playPageTurn } from "../lib/pageTurnSound.js";
import StreakFlameHero from "../features/streak/StreakFlameHero.jsx";

const ASSETS = {
  coffee: "/landing/coffee.webp",
  street: "/landing/street.webp",
  desk: "/landing/desk.webp",
  park: "/landing/park.webp",
};

const TABS = [
  { key: "today", label: "Today", bg: "#dce8dd", border: "#c7d8c9", left: "Today · Dec 21", right: "p. 49" },
  { key: "history", label: "History", bg: "#f3e8c8", border: "#e0d0a5", left: "Archive · 168 pages", right: "Search & Filter" },
  { key: "reflect", label: "Reflect", bg: "#e7e1f0", border: "#d1c7e0", left: "Reflect · Weekly & Chat", right: "Pixels & EN · VI" },
  { key: "recap", label: "Recap", bg: "#f6e2ab", border: "#dfb85b", left: "Annual Recap · 2026", right: "Your Year in Pages", isRecap: true },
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

const SCENIC_SCENES = [
  {
    id: "fishing",
    label: "Fishing Dock",
    themeName: "Lakeside Fishing Pier",
    music: "Lake & breeze",
    lumiTip: "Lumi casts a quiet line while your thoughts settle.",
    sampleLine: "“Walked home right before sunset. Left my phone in my coat for an entire hour.”",
  },
  {
    id: "rainy-forest",
    label: "Rainy Forest",
    themeName: "Rainy Forest Porch",
    music: "Rain on pines",
    lumiTip: "Sheltered under pine eaves with warm tea as rain softens the pace.",
    sampleLine: "“Listened to rain on the cedar porch and finally let a busy week slow down.”",
  },
  {
    id: "campfire",
    label: "Campfire",
    themeName: "Starry Meadow Campfire",
    music: "Crackling hearth",
    lumiTip: "Embers drift into the night sky while Lumi keeps watch beside the tent.",
    sampleLine: "“Sat by the embers until midnight, naming three things I am ready to carry forward.”",
  },
];

const STREAK_SHOWCASE_TIERS = [
  {
    id: "spark",
    days: 1,
    label: "Day 1 · Spark",
    badge: "FIRST SPARK",
    headline: "Warm lantern ignition",
    note: "Page one lights Lumi's paper lantern with a gentle amber glow.",
  },
  {
    id: "blaze",
    days: 7,
    label: "Day 7 · Blaze",
    badge: "SEVEN-DAY BLAZE",
    headline: "Steady hearth flame",
    note: "A full week of reflection fans golden embers around Lumi.",
  },
  {
    id: "supernova",
    days: 14,
    label: "Day 14 · Blue Flame",
    badge: "BLUE FLAME",
    headline: "Sapphire focus aura",
    note: "Two quiet weeks shift the flame into a rare calm blue aura.",
  },
  {
    id: "legend",
    days: 30,
    label: "Day 30+ · Legend",
    badge: "LANTERN LEGEND",
    headline: "Radiant starlight halo",
    note: "A full month of pages crowns Lumi in full golden starburst.",
  },
];

const HEAT_LEVELS = [0, 1, 0, 2, 3, 0, 1, 4, 1, 2, 0, 3, 1, 0, 2, 1, 2, 1, 2, 3, 1];
const HEAT_SHADES = ["#f5f3ec", "#e2ebe4", "#cfe0d2", "#b5cfba", "#8eb497"];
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

function FlameBadgeIcon() {
  return (
    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path
        d="M12 2.5C12 2.5 18 7.8 18 13.5C18 17.6 15.3 20.5 12 20.5C8.7 20.5 6 17.6 6 13.5C6 10.6 7.5 8.1 9.1 6.4C9.2 8.2 10.2 9.4 11.4 9.7C10.9 7.2 12 2.5 12 2.5Z"
        fill="#ea6a28"
      />
      <path
        d="M12 11.5C12 11.5 14.5 13.8 14.5 16.2C14.5 17.9 13.4 19.2 12 19.2C10.6 19.2 9.5 17.9 9.5 16.2C9.5 14.6 10.7 13 12 11.5Z"
        fill="#ffe08a"
      />
    </svg>
  );
}

function MusicNoteIcon() {
  return (
    <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M9 18V5l12-2v13" />
      <circle cx="6" cy="18" r="3" />
      <circle cx="18" cy="16" r="3" />
    </svg>
  );
}

function PeekingLumiSvg() {
  return (
    <svg width="78" height="64" viewBox="0 0 110 90" fill="none" aria-hidden="true" className="aj-peek-lumi-svg">
      <defs>
        <radialGradient id="ajPeekMochi" cx="45%" cy="35%" r="65%">
          <stop offset="0%" stopColor="#fffdf7" />
          <stop offset="72%" stopColor="#f7efe0" />
          <stop offset="100%" stopColor="#e8d8bc" />
        </radialGradient>
        <linearGradient id="ajPeekLeaf" x1="0%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stopColor="#89b294" />
          <stop offset="100%" stopColor="#4f795c" />
        </linearGradient>
      </defs>
      {/* Tiny hanging lantern on left */}
      <circle cx="19" cy="52" r="14" fill="#ffd97d" opacity="0.28" />
      <line x1="19" y1="30" x2="19" y2="42" stroke="#6f533a" strokeWidth="2" strokeLinecap="round" />
      <rect x="13" y="42" width="12" height="15" rx="4" fill="#ffe79e" stroke="#6f533a" strokeWidth="2" />
      <path d="M19 46 C19 46 22 49.5 22 52 C22 53.8 20.6 55 19 55 C17.4 55 16 53.8 16 52 C16 49.5 19 46 19 46 Z" fill="#ff8426" />
      {/* Mochi head & shoulders peeking */}
      <path
        d="M31 76 C29 52 38 34 60 34 C82 34 91 52 89 76 Z"
        fill="url(#ajPeekMochi)"
        stroke="#765c47"
        strokeWidth="2.8"
        strokeLinejoin="round"
      />
      {/* Rosy cheeks & happy eyes */}
      <ellipse cx="44" cy="59" rx="6" ry="3.6" fill="#f1a68d" opacity="0.72" />
      <ellipse cx="76" cy="59" rx="6" ry="3.6" fill="#f1a68d" opacity="0.72" />
      <path d="M45 53 Q50 48 55 53" stroke="#534031" strokeWidth="2.4" strokeLinecap="round" />
      <path d="M65 53 Q70 48 75 53" stroke="#534031" strokeWidth="2.4" strokeLinecap="round" />
      <path d="M56 59 Q60 63 64 59" stroke="#534031" strokeWidth="2.2" strokeLinecap="round" />
      {/* Sage leaf cap */}
      <path d="M60 22 C56 14 48 11 43 14 C46 21 53 23 60 22 Z" fill="#9bc0a4" stroke="#3f5d49" strokeWidth="2" strokeLinejoin="round" />
      <path d="M31 44 C36 28 48 21 60 21 C72 21 84 28 89 44 C80 41 72 45 60 40 C48 45 40 41 31 44 Z" fill="url(#ajPeekLeaf)" stroke="#3f5d49" strokeWidth="2.4" strokeLinejoin="round" />
      {/* Paws resting on top cover edge */}
      <ellipse cx="42" cy="76" rx="8" ry="5.5" fill="url(#ajPeekMochi)" stroke="#765c47" strokeWidth="2.4" />
      <ellipse cx="78" cy="76" rx="8" ry="5.5" fill="url(#ajPeekMochi)" stroke="#765c47" strokeWidth="2.4" />
    </svg>
  );
}

function ScenicMiniSvg({ sceneId }) {
  if (sceneId === "rainy-forest") {
    return (
      <svg viewBox="0 0 480 280" preserveAspectRatio="xMidYMid slice" className="aj-scenic-svg" aria-hidden="true">
        <defs>
          <linearGradient id="lpRainSky" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#1b312f" />
            <stop offset="100%" stopColor="#2c4e48" />
          </linearGradient>
        </defs>
        <rect width="480" height="280" fill="url(#lpRainSky)" />
        <path d="M0 210 Q120 170 240 198 Q360 225 480 180 L480 280 L0 280 Z" fill="#213c36" opacity="0.85" />
        <polygon points="56,95 14,225 98,225" fill="#172d28" opacity="0.85" />
        <polygon points="124,120 88,235 160,235" fill="#1e3832" opacity="0.82" />
        <polygon points="365,105 318,238 412,238" fill="#172d28" opacity="0.85" />
        <polygon points="435,88 386,245 480,245" fill="#132521" opacity="0.9" />
        <ellipse cx="240" cy="186" rx="220" ry="26" fill="#9bc7bb" opacity="0.11" />
        <g stroke="#cde7df" strokeWidth="1.4" strokeLinecap="round" opacity="0.32">
          <line x1="70" y1="30" x2="54" y2="74" />
          <line x1="150" y1="54" x2="134" y2="98" />
          <line x1="250" y1="24" x2="234" y2="68" />
          <line x1="332" y1="62" x2="316" y2="106" />
          <line x1="418" y1="34" x2="402" y2="78" />
          <line x1="294" y1="126" x2="278" y2="170" />
          <line x1="196" y1="142" x2="180" y2="186" />
        </g>
        <ellipse cx="386" cy="182" rx="42" ry="42" fill="#ffd98a" opacity="0.14" />
      </svg>
    );
  }

  if (sceneId === "campfire") {
    return (
      <svg viewBox="0 0 480 280" preserveAspectRatio="xMidYMid slice" className="aj-scenic-svg" aria-hidden="true">
        <defs>
          <linearGradient id="lpCampSky" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#101829" />
            <stop offset="100%" stopColor="#26253b" />
          </linearGradient>
        </defs>
        <rect width="480" height="280" fill="url(#lpCampSky)" />
        <path d="M92 52 A16 16 0 1 0 92 84 A12 12 0 1 1 92 52 Z" fill="#fff2c2" opacity="0.82" />
        <g fill="#fff4d1" opacity="0.72">
          <circle cx="164" cy="44" r="1.5" />
          <circle cx="238" cy="64" r="1.3" />
          <circle cx="312" cy="38" r="1.7" />
          <circle cx="394" cy="58" r="1.4" />
          <circle cx="434" cy="96" r="1.2" />
        </g>
        <path d="M0 220 Q160 194 310 212 Q400 222 480 202 L480 280 L0 280 Z" fill="#171d29" />
        {/* Silhouette tent */}
        <polygon points="315,212 372,154 428,212" fill="#2b3344" stroke="#475066" strokeWidth="1.5" />
        {/* Warm campfire glow & flame */}
        <ellipse cx="364" cy="224" rx="82" ry="38" fill="#ff9f43" opacity="0.22" />
        <path d="M364 192 C364 192 376 205 375 214 C374 221 369 225 364 225 C359 225 354 221 353 214 C352 205 364 192 364 192 Z" fill="#ff8f32" opacity="0.85" />
        <path d="M364 203 C364 203 370 210 369.5 216 C369 220 366.5 222.5 364 222.5 C361.5 222.5 359 220 358.5 216 C358 210 364 203 364 203 Z" fill="#ffe699" opacity="0.92" />
        <circle cx="348" cy="176" r="2" fill="#ffd275" opacity="0.8" />
        <circle cx="382" cy="164" r="1.8" fill="#ffb85c" opacity="0.7" />
        <circle cx="328" cy="190" r="1.6" fill="#ffe29a" opacity="0.65" />
      </svg>
    );
  }

  return (
    <svg viewBox="0 0 480 280" preserveAspectRatio="xMidYMid slice" className="aj-scenic-svg" aria-hidden="true">
      <defs>
        <linearGradient id="lpFishSky" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#1e363c" />
          <stop offset="56%" stopColor="#355553" />
          <stop offset="100%" stopColor="#1b3235" />
        </linearGradient>
      </defs>
      <rect width="480" height="280" fill="url(#lpFishSky)" />
      <circle cx="370" cy="130" r="46" fill="#f7cf86" opacity="0.18" />
      <circle cx="370" cy="130" r="18" fill="#ffe8b0" opacity="0.35" />
      <path d="M0 165 Q110 138 220 154 Q350 172 480 144 L480 178 L0 178 Z" fill="#234240" opacity="0.9" />
      <rect y="176" width="480" height="104" fill="#183034" />
      {/* Sunlight water ripples */}
      <g stroke="#f6d594" strokeWidth="2" strokeLinecap="round" opacity="0.36">
        <line x1="330" y1="192" x2="404" y2="192" />
        <line x1="348" y1="206" x2="394" y2="206" />
        <line x1="316" y1="220" x2="412" y2="220" />
      </g>
      {/* Wooden pier corner & floating bobber */}
      <polygon points="290,224 480,224 480,280 250,280" fill="#4f3724" opacity="0.88" />
      <line x1="276" y1="242" x2="480" y2="242" stroke="#362417" strokeWidth="1.5" opacity="0.7" />
      <ellipse cx="226" cy="216" rx="14" ry="4" fill="none" stroke="#d5efe6" strokeWidth="1.4" opacity="0.45" />
      <circle cx="226" cy="213" r="4.5" fill="#e06753" opacity="0.9" />
    </svg>
  );
}

function StreakCelebrationPreview({ tier }) {
  const [hasEntered, setHasEntered] = useState(false);
  const previewRef = useRef(null);

  useEffect(() => {
    const node = previewRef.current;
    if (!node || hasEntered) return;
    if (!window.IntersectionObserver) {
      setHasEntered(true);
      return;
    }

    const observer = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting) {
        setHasEntered(true);
        observer.disconnect();
      }
    }, { threshold: 0.2 });
    observer.observe(node);
    return () => observer.disconnect();
  }, [hasEntered]);

  return (
    <div
      ref={previewRef}
      className={`aj-streak-overlay aj-streak-tier--${tier.id} aj-lp-streak-celebration${hasEntered ? " is-ignited" : ""}`}
    >
      <StreakFlameHero tier={tier.id} phase={hasEntered ? "ignite" : "idle"} showBurst={hasEntered} />
      <div className={`aj-streak-num-wrap${hasEntered ? " is-visible" : ""}`}>
        <p className="aj-streak-number">{tier.days}</p>
        <p className="aj-streak-label">day streak!</p>
      </div>
      <div className="aj-week-box" aria-hidden="true">
        <div className="aj-week-inner">
          <div className="aj-week-track"><div className="aj-week-fill" style={{ width: "16.67%" }} /></div>
          <div className="aj-week-grid">
            {["M", "T", "W", "T", "F", "S", "S"].map((day, index) => (
              <div key={index} className="aj-day-col">
                <span className={`aj-day-letter${index === 1 ? " is-today" : ""}`}>{day}</span>
                <span className={`aj-day-circle${index === 0 ? " is-past" : index === 1 ? " is-stamped" : ""}`}>
                  {index < 2 ? "✓" : "·"}
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

export default function LandingPage() {
  const [activeTab, setActiveTab] = useState("today");
  const [paperText, setPaperText] = useState(
    "Rain tapped on the window all morning. Made slow coffee before opening my laptop and finished two chapters in quiet."
  );
  const [reviewMeta, setReviewMeta] = useState({ category: "Personal", title: "" });

  const [activeSceneId, setActiveSceneId] = useState("fishing");
  const [speaking, setSpeaking] = useState(false);
  const [voiceOutput, setVoiceOutput] = useState(SCENIC_SCENES[0].sampleLine);
  const [bars, setBars] = useState(INITIAL_BARS);
  const voiceTimerRef = useRef(null);

  const [selectedKeepsake, setSelectedKeepsake] = useState(0);
  const [selectedDay, setSelectedDay] = useState(19);
  const [selectedTierId, setSelectedTierId] = useState("supernova");

  useEffect(() => {
    return () => {
      if (voiceTimerRef.current) clearInterval(voiceTimerRef.current);
    };
  }, []);

  const currentTab = TABS.find((t) => t.key === activeTab) || TABS[0];
  const currentKeepsake = KEEPSAKES[selectedKeepsake];
  const activeScene = SCENIC_SCENES.find((s) => s.id === activeSceneId) || SCENIC_SCENES[0];
  const selectedTier = STREAK_SHOWCASE_TIERS.find((t) => t.id === selectedTierId) || STREAK_SHOWCASE_TIERS[2];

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

  function selectScene(scene) {
    if (voiceTimerRef.current) {
      clearInterval(voiceTimerRef.current);
      voiceTimerRef.current = null;
    }
    setSpeaking(false);
    setBars(INITIAL_BARS);
    setActiveSceneId(scene.id);
    setVoiceOutput(scene.sampleLine);
  }

  function toggleVoiceSimulation() {
    if (speaking) {
      clearInterval(voiceTimerRef.current);
      setSpeaking(false);
      setBars(INITIAL_BARS);
      return;
    }

    setSpeaking(true);
    const words = activeScene.sampleLine.split(" ");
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
            <a href="#capture">Write &amp; Scenic Voice</a>
            <a href="#pixels">Pixels &amp; Recap</a>
            <a href="#journey">Lumi &amp; Streaks</a>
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
              A calm open-book journal to write, speak under quiet skies, and look back on your year with Lumi.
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
            <div className="aj-peek-lumi-bar">
              <PeekingLumiSvg />
              <div className="aj-peek-lumi-note">
                <span className="aj-mono aj-peek-lumi-tag">Lumi · Companion</span>
                <p className="aj-peek-lumi-copy">
                  Turns pages with you, naps under a quilt when idle, and cheers every streak milestone.
                </p>
              </div>
            </div>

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
                          <span className="aj-flame-pill">
                            <FlameBadgeIcon />
                            <span>14-day streak</span>
                          </span>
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

                  {activeTab === "history" && (
                    <>
                      <div className="aj-lp-page">
                        <div style={{ borderRadius: 8, border: "1px solid #e3e1d6", background: "#fcfaf4", padding: "0.5rem 0.75rem", fontSize: 12, color: "#66756d" }}>
                          Search archive pages...
                        </div>
                        <div style={{ display: "flex", flexWrap: "wrap", gap: "0.4rem", marginTop: "1rem", fontSize: 11 }}>
                          <span style={{ borderRadius: 999, background: "#e2ebe4", padding: "0.25rem 0.65rem", fontWeight: 500 }}>All 168</span>
                          <span style={{ borderRadius: 999, border: "1px solid #e3e1d6", padding: "0.25rem 0.65rem", color: "#66756d" }}>Personal</span>
                          <span style={{ borderRadius: 999, border: "1px solid #e3e1d6", padding: "0.25rem 0.65rem", color: "#66756d" }}>Study</span>
                          <span style={{ borderRadius: 999, border: "1px solid #e3e1d6", padding: "0.25rem 0.65rem", color: "#66756d" }}>Habits</span>
                          <span style={{ borderRadius: 999, border: "1px solid #e3e1d6", padding: "0.25rem 0.65rem", color: "#66756d" }}>Work</span>
                        </div>
                        <p style={{ margin: "1.25rem 0 0", fontSize: 12, color: "#66756d", lineHeight: 1.55 }}>
                          Browse every written page, voice transcript, and AI title across the year.
                        </p>
                      </div>
                      <div className="aj-lp-page" style={{ display: "flex", flexDirection: "column", gap: "0.75rem" }}>
                        <div style={{ display: "flex", alignItems: "center", gap: "0.75rem", borderRadius: 12, border: "1px solid #ece9df", padding: "0.6rem" }}>
                          <img src={ASSETS.coffee} alt="Coffee" className="aj-pixel-art" style={{ width: 48, height: 48, borderRadius: 8, objectFit: "cover" }} />
                          <div>
                            <p style={{ margin: 0, fontSize: 12, fontWeight: 600 }}>Rainy balcony coffee</p>
                            <p style={{ margin: "2px 0 0", fontSize: 11, color: "#66756d" }}>Dec 15 · Personal</p>
                          </div>
                        </div>
                        <div style={{ display: "flex", alignItems: "center", gap: "0.75rem", borderRadius: 12, border: "1px solid #ece9df", padding: "0.6rem" }}>
                          <img src={ASSETS.street} alt="Street" className="aj-pixel-art" style={{ width: 48, height: 48, borderRadius: 8, objectFit: "cover" }} />
                          <div>
                            <p style={{ margin: 0, fontSize: 12, fontWeight: 600 }}>Sunset walk home</p>
                            <p style={{ margin: "2px 0 0", fontSize: 11, color: "#66756d" }}>Dec 17 · Habits</p>
                          </div>
                        </div>
                      </div>
                    </>
                  )}

                  {activeTab === "reflect" && (
                    <>
                      <div className="aj-lp-page" style={{ display: "flex", flexDirection: "column", justifyContent: "space-between", gap: "0.85rem" }}>
                        <div>
                          <span style={{ display: "inline-block", borderRadius: 999, background: "#e7e1f0", color: "#3d2f54", padding: "0.2rem 0.65rem", fontSize: 11, fontWeight: 500 }}>
                            2 questions for you
                          </span>
                          <p className="aj-editorial" style={{ fontSize: "1.12rem", margin: "0.65rem 0 0", lineHeight: 1.4 }}>
                            “What protected your calmest morning this week?”
                          </p>
                        </div>
                        <div style={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: 8 }}>
                          <img src={ASSETS.coffee} alt="Mon" className="aj-pixel-art" style={{ width: "100%", aspectRatio: "1/1", borderRadius: 8, objectFit: "cover" }} />
                          <img src={ASSETS.street} alt="Wed" className="aj-pixel-art" style={{ width: "100%", aspectRatio: "1/1", borderRadius: 8, objectFit: "cover" }} />
                          <img src={ASSETS.desk} alt="Fri" className="aj-pixel-art" style={{ width: "100%", aspectRatio: "1/1", borderRadius: 8, objectFit: "cover" }} />
                          <img src={ASSETS.park} alt="Sun" className="aj-pixel-art" style={{ width: "100%", aspectRatio: "1/1", borderRadius: 8, objectFit: "cover" }} />
                        </div>
                      </div>
                      <div className="aj-lp-page" style={{ display: "flex", flexDirection: "column", justifyContent: "center", gap: "0.75rem" }}>
                        <div style={{ alignSelf: "flex-end", borderRadius: "16px 16px 4px 16px", background: "#46735c", color: "#fffdf8", padding: "0.55rem 0.85rem", fontSize: 12 }}>
                          When did I feel most rested?
                        </div>
                        <p style={{ margin: 0, fontSize: 12, lineHeight: 1.6 }}>
                          Slow rainy coffee on Dec 15 and sitting on the park bench before dusk on Dec 21.
                        </p>
                        <div style={{ display: "flex", gap: 6 }}>
                          <span style={{ borderRadius: 999, background: "#e2ebe4", color: "#315945", padding: "0.2rem 0.6rem", fontSize: 10, fontWeight: 500 }}>Dec 15 ↗</span>
                          <span style={{ borderRadius: 999, background: "#e2ebe4", color: "#315945", padding: "0.2rem 0.6rem", fontSize: 10, fontWeight: 500 }}>Dec 21 ↗</span>
                        </div>
                      </div>
                    </>
                  )}

                  {activeTab === "recap" && (
                    <>
                      <div className="aj-lp-page aj-recap-spread-left">
                        <span className="aj-mono aj-recap-pill">2026 · Wrapped</span>
                        <h3 className="aj-editorial aj-recap-title">2026 · Your Year in Pages</h3>
                        <div className="aj-recap-metrics">
                          <div className="aj-recap-metric">
                            <span className="aj-editorial aj-recap-metric-val">168</span>
                            <span className="aj-mono aj-recap-metric-lbl">pages</span>
                          </div>
                          <div className="aj-recap-metric">
                            <span className="aj-editorial aj-recap-metric-val">19-day</span>
                            <span className="aj-mono aj-recap-metric-lbl">longest streak</span>
                          </div>
                        </div>
                        <div className="aj-recap-archetype">
                          <span className="aj-mono" style={{ fontSize: 10, textTransform: "uppercase", letterSpacing: "0.08em", color: "#7a5b21" }}>
                            Archetype
                          </span>
                          <p className="aj-editorial" style={{ margin: "0.2rem 0 0", fontSize: "1.15rem", fontWeight: 500 }}>
                            The Night Owl
                          </p>
                        </div>
                      </div>
                      <div className="aj-lp-page aj-recap-spread-right">
                        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", fontSize: 11, color: "#66756d" }}>
                          <span className="aj-mono">Polaroid Album</span>
                          <span>4 keepsakes</span>
                        </div>
                        <div className="aj-recap-polaroids">
                          <figure className="aj-recap-mini-polaroid">
                            <img src={ASSETS.coffee} alt="Coffee keepsake" className="aj-pixel-art" />
                            <figcaption className="aj-mono">Dec 15</figcaption>
                          </figure>
                          <figure className="aj-recap-mini-polaroid">
                            <img src={ASSETS.street} alt="Street keepsake" className="aj-pixel-art" />
                            <figcaption className="aj-mono">Dec 17</figcaption>
                          </figure>
                          <figure className="aj-recap-mini-polaroid">
                            <img src={ASSETS.desk} alt="Desk keepsake" className="aj-pixel-art" />
                            <figcaption className="aj-mono">Dec 19</figcaption>
                          </figure>
                          <figure className="aj-recap-mini-polaroid">
                            <img src={ASSETS.park} alt="Park keepsake" className="aj-pixel-art" />
                            <figcaption className="aj-mono">Dec 21</figcaption>
                          </figure>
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
                  onClick={() => {
                    if (activeTab !== t.key) playPageTurn();
                    setActiveTab(t.key);
                  }}
                  className={`aj-tab ${t.isRecap ? "aj-tab--recap" : ""} ${activeTab === t.key ? "is-active" : ""}`}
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
            <h2 className="aj-editorial aj-h2">Type on ruled paper, or speak in a quiet scene.</h2>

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

              {/* Interactive Scenic Voice Studio */}
              <div className={`aj-voice-card is-scene-${activeScene.id}`} data-scenic={activeScene.id}>
                <ScenicMiniSvg sceneId={activeScene.id} />

                <div className="aj-voice-content">
                  <div className="aj-voice-top">
                    <span className="aj-mono aj-voice-status">
                      <span className={`aj-voice-dot ${speaking ? "is-live" : ""}`} />
                      <span>{speaking ? "Listening..." : "Scenic Voice Studio"}</span>
                    </span>

                    <span className="aj-mono aj-music-badge">
                      <MusicNoteIcon />
                      <span>{activeScene.music}</span>
                    </span>
                  </div>

                  <div className="aj-scenic-pills" role="group" aria-label="Scenic Voice Studio atmospheres">
                    {SCENIC_SCENES.map((scene) => (
                      <button
                        key={scene.id}
                        type="button"
                        aria-pressed={activeScene.id === scene.id}
                        onClick={() => selectScene(scene)}
                        className={`aj-scenic-pill ${activeScene.id === scene.id ? "is-active" : ""}`}
                      >
                        {scene.label}
                      </button>
                    ))}
                  </div>

                  <div className="aj-waveform" aria-hidden="true">
                    {bars.map((h, i) => (
                      <span key={i} className="aj-wave-bar" style={{ height: `${h}px` }} />
                    ))}
                  </div>

                  <p className="aj-editorial" style={{ fontSize: "1.22rem", lineHeight: 1.38, margin: 0 }}>
                    {voiceOutput}
                  </p>
                </div>

                <div className="aj-voice-footer">
                  <p className="aj-lumi-tip">
                    <span className="aj-mono aj-lumi-tip-tag">Lumi</span>
                    <span>{activeScene.lumiTip}</span>
                  </p>
                  <button
                    type="button"
                    onClick={toggleVoiceSimulation}
                    className="aj-lp-btn aj-voice-sim-btn"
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
            <p className="aj-section-sub">
              Every daily memory becomes a keepsake Polaroid, collected into your Annual Recap album at the end of the year.
            </p>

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

        {/* LUMI & TIERED STREAKS */}
        <section id="journey" className="aj-section">
          <div className="aj-container">
            <div className="aj-journey-head">
              <h2 className="aj-editorial aj-h2">Quiet streaks &amp; milestones with Lumi.</h2>
              <p className="aj-section-sub">
                Track daily pages on your calendar and watch Lumi&apos;s flame evolve as your habit grows.
              </p>
            </div>

            <div className="aj-journey-grid">
              {/* Interactive Streak Milestones with Lumi */}
              <div className="aj-card aj-milestones-card">
                <div className="aj-milestones-top">
                  <div>
                    <span className="aj-mono aj-tier-badge">{selectedTier.badge}</span>
                    <h3 className="aj-editorial aj-milestones-title">{selectedTier.headline}</h3>
                    <p className="aj-milestones-note">{selectedTier.note}</p>
                  </div>
                </div>

                <div className="aj-lp-streak-preview">
                  <StreakCelebrationPreview key={selectedTier.id} tier={selectedTier} />
                </div>

                <div className="aj-tier-buttons" role="group" aria-label="Streak milestones">
                  {STREAK_SHOWCASE_TIERS.map((tier) => (
                    <button
                      key={tier.id}
                      type="button"
                      aria-pressed={selectedTier.id === tier.id}
                      onClick={() => setSelectedTierId(tier.id)}
                      className={`aj-tier-btn ${selectedTier.id === tier.id ? "is-active" : ""}`}
                    >
                      {tier.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* December Calendar Heatmap */}
              <div className="aj-card">
                <div style={{ display: "flex", alignItems: "baseline", justifyContent: "space-between", gap: "1rem", flexWrap: "wrap" }}>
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
