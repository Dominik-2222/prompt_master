import React, { useMemo, useState } from "react";
import "./App.css";

const POPULAR_SERVICES = [
  { id: "carpentry", title: "Custom Furniture", subtitle: "Kitchens, tables & cabinetry", icon: "🪵", count: 42 },
  { id: "tires", title: "Tire & Auto Service", subtitle: "Tire change, balancing & repair", icon: "🛞", count: 31 },
  { id: "renovation", title: "Home Renovation", subtitle: "Painting, flooring & tiling", icon: "🏠", count: 58 },
  { id: "plumbing", title: "Plumbing & Heating", subtitle: "Installations & urgent fixes", icon: "🔧", count: 27 },
  { id: "electrical", title: "Electrical Services", subtitle: "Wiring, lighting & panels", icon: "⚡", count: 24 },
  { id: "tailoring", title: "Tailoring & Sewing", subtitle: "Alterations & custom pieces", icon: "🧵", count: 19 },
  { id: "landscaping", title: "Garden & Landscaping", subtitle: "Lawns, terraces & patios", icon: "🌿", count: 33 },
  { id: "crafts", title: "Artisan Crafts", subtitle: "Ceramics, leather & decor", icon: "🎨", count: 16 },
  { id: "handyman", title: "Handyman & Assembly", subtitle: "Mounting, repairs & small jobs", icon: "🛠️", count: 49 },
];

const INITIAL_CONTRACTORS = [
  {
    id: "john-smith",
    name: "John Smith",
    business: "Oak & Joinery Studio",
    category: "Custom Furniture",
    categoryId: "carpentry",
    headline: "Carpenter · Custom Furniture",
    city: "Chicago, IL",
    area: "Chicago & suburbs",
    radius: "Up to 30 miles",
    rating: "4.9",
    reviewsCount: 28,
    experience: 8,
    price: 500,
    pricingModel: "Custom quote",
    leadTime: "2–4 weeks",
    transport: true,
    installation: true,
    acceptingOrders: true,
    memberSince: "March 2024",
    responseTime: "within 1 day",
    preferredContact: "Message",
    avatar: "https://images.unsplash.com/photo-1500648767791-00dcc994a43e?auto=format&fit=crop&w=300&q=85",
    cover: "https://images.unsplash.com/photo-1600210492486-724fe5c67fb0?auto=format&fit=crop&w=1600&q=85",
    about:
      "For 8 years I have been crafting furniture that blends functionality with simple, timeless design. I specialize in bespoke home and apartment furnishings — from initial measurements and design to final installation. I love working with natural solid wood and paying attention to every detail.",
    tags: ["Custom furniture", "Natural wood", "Design & installation", "Restoration"],
    gallery: [
      {
        title: "Custom Kitchen",
        img: "https://images.unsplash.com/photo-1600585154340-be6161a56a0c?auto=format&fit=crop&w=600&q=85",
      },
      {
        title: "Solid Oak Table",
        img: "https://images.unsplash.com/photo-1533090481720-856c6e3c1fdc?auto=format&fit=crop&w=600&q=85",
      },
      {
        title: "Built-in Wardrobe",
        img: "https://images.unsplash.com/photo-1595428774223-ef52624120d2?auto=format&fit=crop&w=600&q=85",
      },
    ],
    services: [
      { name: "Custom kitchens", desc: "Design, crafting, and installation" },
      { name: "Wardrobes & closets", desc: "Tailored storage built to fit your space" },
      { name: "Tables & desks", desc: "Handcrafted from solid hardwood" },
      { name: "Furniture restoration", desc: "Refinishing and structural repair" },
    ],
    reviews: [
      {
        author: "Anna",
        date: "November 14, 2026",
        text: "Great communication and very meticulous craftsmanship. Our kitchen looks exactly as we planned.",
      },
      {
        author: "Michael",
        date: "October 2, 2026",
        text: "Sturdy custom wardrobe, delivered right on schedule. Highly recommended!",
      },
    ],
  },
  {
    id: "apex-tires",
    name: "Marcus Rivera",
    business: "Apex Mobile Tire & Auto",
    category: "Tire & Auto Service",
    categoryId: "tires",
    headline: "Mobile Tire Specialist · Balancing & Roadside",
    city: "Austin, TX",
    area: "Austin Metro",
    radius: "Up to 25 miles",
    rating: "4.8",
    reviewsCount: 41,
    experience: 10,
    price: 85,
    pricingModel: "Fixed rate",
    leadTime: "Same day – 2 days",
    transport: true,
    installation: true,
    acceptingOrders: true,
    memberSince: "January 2024",
    responseTime: "within 2 hours",
    preferredContact: "Message",
    avatar: "https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?auto=format&fit=crop&w=300&q=85",
    cover: "https://images.unsplash.com/photo-1486262715619-67b85e0b08d3?auto=format&fit=crop&w=1600&q=85",
    about:
      "Fast, reliable tire mounting, seasonal swaps, wheel balancing, and emergency puncture repairs right at your driveway or workplace.",
    tags: ["Mobile tire swap", "Wheel balancing", "TPMS sensors", "Emergency repair"],
    gallery: [
      {
        title: "Alloy Wheel Balancing",
        img: "https://images.unsplash.com/photo-1580273916550-e323be2ae537?auto=format&fit=crop&w=600&q=85",
      },
      {
        title: "Seasonal Tire Change",
        img: "https://images.unsplash.com/photo-1619642751034-765dfdf7c58e?auto=format&fit=crop&w=600&q=85",
      },
      {
        title: "Brake & Hub Check",
        img: "https://images.unsplash.com/photo-1487754180451-c456f719a1fc?auto=format&fit=crop&w=600&q=85",
      },
    ],
    services: [
      { name: "Seasonal tire swap", desc: "At your home or office" },
      { name: "Precision balancing", desc: "Vibration-free highway driving" },
      { name: "Flat tire repair", desc: "Same-day patching and valve check" },
      { name: "TPMS programming", desc: "Sensor diagnostics and replacement" },
    ],
    reviews: [
      {
        author: "Sarah",
        date: "November 20, 2026",
        text: "Swapped all four winter tires in my driveway in 40 minutes. Super convenient!",
      },
    ],
  },
  {
    id: "elena-renovations",
    name: "Elena Novak",
    business: "Novak Interiors & Remodeling",
    category: "Home Renovation",
    categoryId: "renovation",
    headline: "Interior Remodeling · Tiling & Finishing",
    city: "Seattle, WA",
    area: "Seattle & Bellevue",
    radius: "Up to 30 miles",
    rating: "5.0",
    reviewsCount: 19,
    experience: 7,
    price: 350,
    pricingModel: "Per project",
    leadTime: "1–3 weeks",
    transport: true,
    installation: true,
    acceptingOrders: true,
    memberSince: "May 2024",
    responseTime: "within 1 day",
    preferredContact: "Message",
    avatar: "https://images.unsplash.com/photo-1544005313-94ddf0286df2?auto=format&fit=crop&w=300&q=85",
    cover: "https://images.unsplash.com/photo-1600585154526-990dced4db0d?auto=format&fit=crop&w=1600&q=85",
    about:
      "Clean, detail-oriented residential remodeling including bathroom tiling, hardwood floor installation, drywall, and interior painting.",
    tags: ["Bathroom remodel", "Painting", "Hardwood floors", "Drywall"],
    gallery: [
      {
        title: "Minimalist Bathroom",
        img: "https://images.unsplash.com/photo-1584622650111-993a426fbf0a?auto=format&fit=crop&w=600&q=85",
      },
      {
        title: "Living Room Finish",
        img: "https://images.unsplash.com/photo-1600210491892-03d54c0aaf87?auto=format&fit=crop&w=600&q=85",
      },
      {
        title: "Oak Flooring",
        img: "https://images.unsplash.com/photo-1513694203232-719a280e022f?auto=format&fit=crop&w=600&q=85",
      },
    ],
    services: [
      { name: "Tile & stone work", desc: "Bathrooms, backsplashes, and entryways" },
      { name: "Interior painting", desc: "Crisp edges and low-VOC paints" },
      { name: "Floor installation", desc: "Engineered wood, vinyl, and laminate" },
      { name: "Full room refresh", desc: "Turnkey preparation and cleanup" },
    ],
    reviews: [
      {
        author: "David",
        date: "October 28, 2026",
        text: "Immaculate tile lines and left the house spotless every evening.",
      },
    ],
  },
];

function SearchIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <circle cx="11" cy="11" r="8" />
      <line x1="21" y1="21" x2="16.65" y2="16.65" />
    </svg>
  );
}

function SparkleIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9L12 3z" />
    </svg>
  );
}

function GearIcon() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <circle cx="12" cy="12" r="3" />
      <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" />
    </svg>
  );
}

export default function App() {
  const [page, setPage] = useState("home"); // "home" | "profile" | "create"
  const [contractors, setContractors] = useState(INITIAL_CONTRACTORS);
  const [selectedContractorId, setSelectedContractorId] = useState(INITIAL_CONTRACTORS[0].id);
  const [toast, setToast] = useState("");

  // Home page search & filter state
  const [searchQuery, setSearchQuery] = useState("");
  const [aiPrompt, setAiPrompt] = useState("");
  const [activeCategory, setActiveCategory] = useState("");
  const [aiResponse, setAiResponse] = useState(
    "Describe what you need — e.g. \"custom oak dining table\" or \"mobile tire change today\" — and PromptAndGet will match the right pro."
  );

  const notify = (msg) => {
    setToast(msg);
    window.clearTimeout(window.__toastTimer);
    window.__toastTimer = window.setTimeout(() => setToast(""), 3000);
  };

  const selectedContractor = useMemo(
    () => contractors.find((c) => c.id === selectedContractorId) || contractors[0],
    [contractors, selectedContractorId]
  );

  const filteredContractors = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const ai = aiPrompt.trim().toLowerCase();
    return contractors.filter((c) => {
      if (activeCategory && c.categoryId !== activeCategory) return false;
      const haystack = `${c.name} ${c.business} ${c.category} ${c.headline} ${c.city} ${c.about} ${c.tags.join(" ")}`.toLowerCase();
      if (q && !haystack.includes(q)) return false;
      if (ai) {
        const keywords = ai.split(/\s+/).filter((w) => w.length > 2);
        if (keywords.length && !keywords.some((kw) => haystack.includes(kw))) return false;
      }
      return true;
    });
  }, [contractors, activeCategory, searchQuery, aiPrompt]);

  const handleAiSearchSubmit = (e) => {
    e.preventDefault();
    if (!aiPrompt.trim()) {
      notify("Enter a short prompt describing what you need.");
      return;
    }
    const q = aiPrompt.toLowerCase();
    if (q.includes("tire") || q.includes("car") || q.includes("wheel") || q.includes("auto")) {
      setActiveCategory("tires");
      setAiResponse("AI Match: Found specialists in Tire & Auto Service ready for mobile or shop visits.");
    } else if (q.includes("wood") || q.includes("table") || q.includes("kitchen") || q.includes("furniture") || q.includes("wardrobe")) {
      setActiveCategory("carpentry");
      setAiResponse("AI Match: Matched verified Custom Furniture & Carpentry makers near you.");
    } else if (q.includes("paint") || q.includes("tile") || q.includes("floor") || q.includes("remodel") || q.includes("bathroom")) {
      setActiveCategory("renovation");
      setAiResponse("AI Match: Highlighting Home Renovation & Interior Finishing specialists.");
    } else {
      setActiveCategory("");
      setAiResponse(`AI Match: Showing specialists aligned with "${aiPrompt}".`);
    }
  };

  const openProfile = (id) => {
    setSelectedContractorId(id);
    setPage("profile");
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const handleCreateProfile = (newContractor) => {
    setContractors((prev) => [newContractor, ...prev]);
    setSelectedContractorId(newContractor.id);
    setPage("profile");
    window.scrollTo({ top: 0, behavior: "smooth" });
    notify(`Profile created for ${newContractor.name}!`);
  };

  return (
    <div className="app-shell">
      <header className="site-header">
        <div className="wrap nav">
          <button className="logo-btn" onClick={() => setPage("home")}>
            Prompt<span>AndGet.</span>
          </button>

          <nav className="navlinks" aria-label="Primary navigation">
            <button className="nav-link" onClick={() => notify("Contact page: support@promptandget.com")}>
              Contact
            </button>
            <button className="nav-link" onClick={() => notify("Help center: Ask a question or browse FAQs.")}>
              Help
            </button>
            <button className="nav-link" onClick={() => notify("Messages: You have 0 unread messages.")}>
              Messages
            </button>
            <button
              className="icon-btn"
              title="Settings"
              aria-label="Settings"
              onClick={() => notify("Account & notification settings.")}
            >
              <GearIcon />
            </button>
          </nav>

          <div className="navright">
            <button className="btn btn-login" onClick={() => notify("Sign-in modal can be connected to your auth provider.")}>
              Log in
            </button>
            <button
              className="btn btn-primary"
              onClick={() => setPage(page === "create" ? "profile" : "create")}
            >
              {page === "create" ? "Sample Profile" : "Profile"}
            </button>
          </div>
        </div>
      </header>

      {page === "home" && (
        <HomePage
          searchQuery={searchQuery}
          setSearchQuery={setSearchQuery}
          aiPrompt={aiPrompt}
          setAiPrompt={setAiPrompt}
          handleAiSearchSubmit={handleAiSearchSubmit}
          aiResponse={aiResponse}
          activeCategory={activeCategory}
          setActiveCategory={setActiveCategory}
          filteredContractors={filteredContractors}
          featuredContractor={contractors[0]}
          onOpenProfile={openProfile}
          onGoCreate={() => setPage("create")}
        />
      )}

      {page === "profile" && (
        <ProfilePage
          contractor={selectedContractor}
          onBackHome={() => setPage("home")}
          onGoCreate={() => setPage("create")}
          notify={notify}
        />
      )}

      {page === "create" && (
        <CreateProfilePage
          onBackHome={() => setPage("home")}
          onSubmitProfile={handleCreateProfile}
        />
      )}

      <footer className="site-footer">
        <div className="wrap">
          PromptAndGet. · Prompt what you need, get the right specialist for the job.
        </div>
      </footer>

      {toast && (
        <div className="toast show" role="status">
          {toast}
        </div>
      )}
    </div>
  );
}

function HomePage({
  searchQuery,
  setSearchQuery,
  aiPrompt,
  setAiPrompt,
  handleAiSearchSubmit,
  aiResponse,
  activeCategory,
  setActiveCategory,
  filteredContractors,
  featuredContractor,
  onOpenProfile,
  onGoCreate,
}) {
  return (
    <main>
      {/* Search Band matching wireframe */}
      <section className="search-band">
        <div className="wrap">
          <div className="search-bar-row">
            <div className="search-box search-box-main">
              <span className="search-icon">
                <SearchIcon />
              </span>
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search services, specialists, or cities..."
                aria-label="Search"
              />
              {searchQuery && (
                <button className="clear-x" onClick={() => setSearchQuery("")} aria-label="Clear search">
                  ×
                </button>
              )}
            </div>

            <form className="search-box search-box-ai" onSubmit={handleAiSearchSubmit}>
              <span className="search-icon ai-icon">
                <SparkleIcon />
              </span>
              <input
                type="text"
                value={aiPrompt}
                onChange={(e) => setAiPrompt(e.target.value)}
                placeholder="Search with AI..."
                aria-label="Search with AI"
              />
              <button type="submit" className="ai-go-btn">
                Match
              </button>
            </form>
          </div>
        </div>
      </section>

      {/* Main 2-column wireframe layout */}
      <div className="wrap home-main">
        <div className="home-grid">
          {/* Left Featured / AI Prompt Panel */}
          <aside className="home-left-panel card">
            <div className="ai-pill">
              <SparkleIcon /> PromptAndGet AI Concierge
            </div>
            <h1 className="home-left-title">Describe your project. Get matched fast.</h1>
            <p className="ai-status-text">{aiResponse}</p>

            <div className="prompt-chips">
              <button
                type="button"
                className="prompt-chip"
                onClick={() => {
                  setAiPrompt("Custom oak dining table");
                  setActiveCategory("carpentry");
                }}
              >
                “Custom oak dining table”
              </button>
              <button
                type="button"
                className="prompt-chip"
                onClick={() => {
                  setAiPrompt("Mobile tire change");
                  setActiveCategory("tires");
                }}
              >
                “Mobile tire change”
              </button>
              <button
                type="button"
                className="prompt-chip"
                onClick={() => {
                  setAiPrompt("Bathroom tile remodel");
                  setActiveCategory("renovation");
                }}
              >
                “Bathroom tile remodel”
              </button>
            </div>

            <div className="featured-mini">
              <div className="featured-mini-label">Featured Specialist</div>
              <div className="featured-mini-row">
                <img src={featuredContractor.avatar} alt={featuredContractor.name} />
                <div>
                  <strong>{featuredContractor.name} ✓</strong>
                  <div className="muted-sm">{featuredContractor.headline}</div>
                  <div className="muted-sm">⭐ {featuredContractor.rating} · {featuredContractor.city}</div>
                </div>
              </div>
              <div className="featured-mini-actions">
                <button className="btn btn-primary btn-sm" onClick={() => onOpenProfile(featuredContractor.id)}>
                  View profile
                </button>
                <button className="btn btn-light btn-sm" onClick={onGoCreate}>
                  + Add your profile
                </button>
              </div>
            </div>
          </aside>

          {/* Right Popular Services 3x3 Panel */}
          <section className="home-right-panel card">
            <div className="panel-top">
              <h2>Popular services:</h2>
              {activeCategory && (
                <button className="reset-filter" onClick={() => setActiveCategory("")}>
                  Show all categories
                </button>
              )}
            </div>

            <div className="popular-grid">
              {POPULAR_SERVICES.map((service) => {
                const isActive = activeCategory === service.id;
                return (
                  <button
                    key={service.id}
                    type="button"
                    className={`service-tile ${isActive ? "active" : ""}`}
                    onClick={() => setActiveCategory(isActive ? "" : service.id)}
                  >
                    <span className="tile-icon">{service.icon}</span>
                    <strong>{service.title}</strong>
                    <small>{service.subtitle}</small>
                  </button>
                );
              })}
            </div>
          </section>
        </div>

        {/* Matching Specialists Directory below the wireframe fold */}
        <section className="results-section">
          <div className="results-head">
            <h2>
              {activeCategory
                ? `Specialists in ${POPULAR_SERVICES.find((s) => s.id === activeCategory)?.title}`
                : "Recommended specialists"}
            </h2>
            <span className="muted-sm">{filteredContractors.length} available</span>
          </div>

          {filteredContractors.length === 0 ? (
            <div className="card empty-state">
              <p>No specialists matched your current filter. Try clearing the search or choosing another service.</p>
              <button
                className="btn btn-light"
                onClick={() => {
                  setSearchQuery("");
                  setAiPrompt("");
                  setActiveCategory("");
                }}
              >
                Reset filters
              </button>
            </div>
          ) : (
            <div className="pro-grid">
              {filteredContractors.map((pro) => (
                <article key={pro.id} className="card pro-card">
                  <div className="pro-card-top">
                    <img className="pro-avatar" src={pro.avatar} alt={pro.name} />
                    <div>
                      <h3>
                        {pro.name} <span className="verified">✓</span>
                      </h3>
                      <div className="muted-sm">{pro.headline}</div>
                      <div className="muted-sm">📍 {pro.city} · ⭐ {pro.rating} ({pro.reviewsCount})</div>
                    </div>
                  </div>
                  <p className="pro-excerpt">{pro.about}</p>
                  <div className="tags">
                    {pro.tags.slice(0, 3).map((tag) => (
                      <span key={tag} className="tag">
                        {tag}
                      </span>
                    ))}
                  </div>
                  <div className="pro-card-footer">
                    <span className="pro-price">from ${pro.price}</span>
                    <button className="btn btn-primary btn-sm" onClick={() => onOpenProfile(pro.id)}>
                      View profile →
                    </button>
                  </div>
                </article>
              ))}
            </div>
          )}
        </section>
      </div>
    </main>
  );
}

function ProfilePage({ contractor, onBackHome, onGoCreate, notify }) {
  return (
    <main className="wrap profile-main">
      <div className="crumb-row">
        <div className="crumb">
          <button className="crumb-link" onClick={onBackHome}>
            Home
          </button>
          &nbsp; / &nbsp;{contractor.category}&nbsp; / &nbsp;Contractor profile
        </div>
        <button className="btn btn-outline btn-sm" onClick={onGoCreate}>
          + Create new profile
        </button>
      </div>

      <section className="hero">
        <div
          className="cover"
          style={{
            backgroundImage: `linear-gradient(110deg,rgba(18,44,33,.25),rgba(18,44,33,.05)), url('${contractor.cover}')`,
          }}
        />
        <div className="profilehead">
          <img className="avatar" src={contractor.avatar} alt={`${contractor.name} profile`} />
          <div className="identity">
            <h1>
              {contractor.name} <span className="verified">✓</span>
            </h1>
            <div className="subtitle">{contractor.headline}</div>
            <div className="meta">
              <span>📍 {contractor.area}</span>
              <span>
                ⭐ <b>{contractor.rating}</b> ({contractor.reviewsCount} reviews)
              </span>
              <span>🛠 {contractor.experience} years of experience</span>
            </div>
          </div>
          <div className="actions">
            <button className="btn btn-outline" onClick={() => notify("Profile saved to favorites!")}>
              ♡ Save
            </button>
            <button
              className="btn btn-primary"
              onClick={() => document.getElementById("contact-box")?.scrollIntoView({ behavior: "smooth" })}
            >
              Message specialist
            </button>
          </div>
        </div>
      </section>

      <div className="layout">
        <div className="maincol">
          <section className="card">
            <h2>About me</h2>
            <p>{contractor.about}</p>
            <div className="tags">
              {contractor.tags.map((t) => (
                <span className="tag" key={t}>
                  {t}
                </span>
              ))}
            </div>
          </section>

          <section className="card">
            <h2>Recent projects</h2>
            <div className="gallery">
              {contractor.gallery.map((item, idx) => (
                <div key={idx}>
                  <img
                    src={item.img}
                    alt={item.title}
                    onClick={() => notify(`Project preview: ${item.title}`)}
                  />
                  <div className="projectname">{item.title}</div>
                </div>
              ))}
            </div>
          </section>

          <section className="card">
            <h2>Services</h2>
            <div className="services">
              {contractor.services.map((srv, idx) => (
                <div className="service" key={idx}>
                  <b>{srv.name}</b>
                  <small>{srv.desc}</small>
                </div>
              ))}
            </div>
          </section>

          <section className="card">
            <h2>
              Client reviews <span className="rating-badge">★ {contractor.rating}/5</span>
            </h2>
            {contractor.reviews.map((rev, idx) => (
              <div className="review" key={idx}>
                <div className="stars">★★★★★</div>
                <p>{rev.text}</p>
                <div className="reviewby">
                  {rev.author} · {rev.date}
                </div>
              </div>
            ))}
          </section>
        </div>

        <aside className="side">
          <section className="card">
            <div className="availability">
              <span className="dot" /> {contractor.acceptingOrders ? "Accepting new requests" : "Currently booked"}
            </div>
            <div className="price">
              from ${contractor.price} <small>/ starting service</small>
            </div>
            <div className="price-note">Final pricing depends on project scope and materials.</div>
            <div className="detailrow">
              <span>Service area</span>
              <b>{contractor.radius}</b>
            </div>
            <div className="detailrow">
              <span>Turnaround time</span>
              <b>{contractor.leadTime}</b>
            </div>
            <div className="detailrow">
              <span>Experience</span>
              <b>{contractor.experience} years</b>
            </div>
            <div className="detailrow">
              <span>Transport</span>
              <b>{contractor.transport ? "Yes" : "No"}</b>
            </div>
            <div className="detailrow">
              <span>Installation</span>
              <b>{contractor.installation ? "Yes" : "No"}</b>
            </div>
          </section>

          <section className="card contact-card" id="contact-box">
            <h2>Have a project in mind?</h2>
            <p>Briefly describe what you need. The specialist will follow up with questions and a tailored quote.</p>
            <button className="btn" onClick={() => notify("Inquiry modal opened for " + contractor.name + ".")}>
              Send inquiry →
            </button>
          </section>

          <section className="card">
            <h2>Details</h2>
            <div className="detailrow">
              <span>Member since</span>
              <b>{contractor.memberSince}</b>
            </div>
            <div className="detailrow">
              <span>Typical response</span>
              <b>{contractor.responseTime}</b>
            </div>
            <div className="detailrow">
              <span>Preferred contact</span>
              <b>{contractor.preferredContact}</b>
            </div>
          </section>
        </aside>
      </div>
    </main>
  );
}

function CreateProfilePage({ onBackHome, onSubmitProfile }) {
  const [name, setName] = useState("");
  const [business, setBusiness] = useState("");
  const [category, setCategory] = useState("Custom Furniture");
  const [city, setCity] = useState("");
  const [headline, setHeadline] = useState("");
  const [about, setAbout] = useState("");
  const [experience, setExperience] = useState("5");
  const [materials, setMaterials] = useState("");
  const [price, setPrice] = useState("250");
  const [pricingModel, setPricingModel] = useState("Custom quote");
  const [leadTime, setLeadTime] = useState("1–2 weeks");
  const [area, setArea] = useState("");
  const [radius, setRadius] = useState("Up to 30 miles");
  const [selectedServices, setSelectedServices] = useState(["Custom kitchens", "Tables & desks"]);
  const [otherServices, setOtherServices] = useState("");
  const [transport, setTransport] = useState(true);
  const [installation, setInstallation] = useState(true);
  const [acceptingOrders, setAcceptingOrders] = useState(true);
  const [avatarUrl, setAvatarUrl] = useState("");
  const [coverUrl, setCoverUrl] = useState("");
  const [portfolioFiles, setPortfolioFiles] = useState([]);

  const toggleService = (service) => {
    setSelectedServices((prev) =>
      prev.includes(service) ? prev.filter((s) => s !== service) : [...prev, service]
    );
  };

  const handleImageUpload = (e, setter) => {
    const file = e.target.files?.[0];
    if (file) setter(URL.createObjectURL(file));
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    const serviceCategoryMap = {
      "Custom Furniture": "carpentry",
      "Tire & Auto Service": "tires",
      "Home Renovation": "renovation",
      "Tailoring & Sewing": "tailoring",
      "Artisan Crafts": "crafts",
      Other: "handyman",
    };

    const allServices = [...selectedServices];
    if (otherServices.trim()) allServices.push(otherServices.trim());

    const newPro = {
      id: `${name.toLowerCase().replace(/\s+/g, "-")}-${Date.now()}`,
      name,
      business: business || name,
      category,
      categoryId: serviceCategoryMap[category] || "handyman",
      headline,
      city,
      area: area || city,
      radius,
      rating: "5.0",
      reviewsCount: 1,
      experience: Number(experience) || 1,
      price: Number(price) || 100,
      pricingModel,
      leadTime: leadTime || "Flexible",
      transport,
      installation,
      acceptingOrders,
      memberSince: "December 2026",
      responseTime: "within 1 day",
      preferredContact: "Message",
      avatar:
        avatarUrl ||
        "https://images.unsplash.com/photo-1534528741775-53994a69daeb?auto=format&fit=crop&w=300&q=85",
      cover:
        coverUrl ||
        "https://images.unsplash.com/photo-1600210492486-724fe5c67fb0?auto=format&fit=crop&w=1600&q=85",
      about,
      tags: materials
        ? materials.split(",").map((m) => m.trim()).filter(Boolean)
        : [category, "Verified Pro"],
      gallery: [
        {
          title: portfolioFiles[0] || "Featured Project",
          img: "https://images.unsplash.com/photo-1600585154340-be6161a56a0c?auto=format&fit=crop&w=600&q=85",
        },
        {
          title: portfolioFiles[1] || "Workshop Detail",
          img: "https://images.unsplash.com/photo-1533090481720-856c6e3c1fdc?auto=format&fit=crop&w=600&q=85",
        },
        {
          title: portfolioFiles[2] || "Completed Work",
          img: "https://images.unsplash.com/photo-1595428774223-ef52624120d2?auto=format&fit=crop&w=600&q=85",
        },
      ],
      services: allServices.map((s) => ({ name: s, desc: "Tailored to your request" })),
      reviews: [
        {
          author: "PromptAndGet Onboarding",
          date: "December 2026",
          text: "Profile verified and ready to receive client prompts.",
        },
      ],
    };

    onSubmitProfile(newPro);
  };

  return (
    <main className="wrap create-wrap">
      <div className="crumb-row">
        <div className="crumb">
          <button className="crumb-link" onClick={onBackHome}>
            Home
          </button>
          &nbsp; / &nbsp;Specialist Dashboard&nbsp; / &nbsp;Create profile
        </div>
      </div>

      <div className="intro">
        <h1>Create your specialist profile</h1>
        <p>
          Fill in your details so clients can discover you on PromptAndGet, explore your services, and view your portfolio. Fields marked * are required.
        </p>
        <div className="progress">
          <span />
          <span />
          <span />
          <span />
        </div>
      </div>

      <form className="create-form" onSubmit={handleSubmit}>
        <section className="section full">
          <h2>1. Basic details</h2>
          <p className="hint">These details appear at the top of your public profile.</p>
          <div className="two">
            <div className="field">
              <label htmlFor="name">Full name *</label>
              <input id="name" required value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. John Smith" />
            </div>
            <div className="field">
              <label htmlFor="business">Business name (optional)</label>
              <input id="business" value={business} onChange={(e) => setBusiness(e.target.value)} placeholder="e.g. Oak & Joinery Studio" />
            </div>
          </div>

          <div className="two">
            <div className="field">
              <label htmlFor="category">Primary specialty *</label>
              <select id="category" required value={category} onChange={(e) => setCategory(e.target.value)}>
                <option>Custom Furniture</option>
                <option>Tire & Auto Service</option>
                <option>Home Renovation</option>
                <option>Tailoring & Sewing</option>
                <option>Artisan Crafts</option>
                <option>Other</option>
              </select>
            </div>
            <div className="field">
              <label htmlFor="city">City *</label>
              <input id="city" required value={city} onChange={(e) => setCity(e.target.value)} placeholder="e.g. Chicago, IL" />
            </div>
          </div>

          <div className="field">
            <label htmlFor="headline">Short tagline *</label>
            <input id="headline" required value={headline} onChange={(e) => setHeadline(e.target.value)} placeholder="e.g. Carpenter · Custom Furniture" />
          </div>

          <div className="two">
            <div className="field">
              <label>Profile photo</label>
              <label className="upload">
                <strong>＋ Upload photo</strong>
                <span>Portrait or company logo works best</span>
                <input type="file" accept="image/*" onChange={(e) => handleImageUpload(e, setAvatarUrl)} />
                {avatarUrl && <img src={avatarUrl} alt="Profile preview" />}
              </label>
            </div>
            <div className="field">
              <label>Cover photo</label>
              <label className="upload">
                <strong>＋ Upload cover</strong>
                <span>Show your workshop or finished project</span>
                <input type="file" accept="image/*" onChange={(e) => handleImageUpload(e, setCoverUrl)} />
                {coverUrl && <img src={coverUrl} alt="Cover preview" />}
              </label>
            </div>
          </div>
        </section>

        <section className="section full">
          <h2>2. About your work</h2>
          <p className="hint">Tell clients about your experience, workflow, and craftsmanship.</p>
          <div className="field">
            <label htmlFor="about">About me *</label>
            <textarea
              id="about"
              required
              value={about}
              onChange={(e) => setAbout(e.target.value)}
              placeholder="Tell clients what you specialize in, what sets your work apart, and what types of projects you enjoy..."
            />
          </div>
          <div className="two">
            <div className="field">
              <label htmlFor="experience">Years of experience</label>
              <input id="experience" type="number" min="0" value={experience} onChange={(e) => setExperience(e.target.value)} />
            </div>
            <div className="field">
              <label htmlFor="materials">Materials / skills (comma-separated)</label>
              <input id="materials" value={materials} onChange={(e) => setMaterials(e.target.value)} placeholder="e.g. Solid oak, veneer, custom joinery" />
            </div>
          </div>
        </section>

        <section className="section">
          <h2>3. Services offered</h2>
          <p className="hint">Select what you provide.</p>
          <div className="checks">
            {[
              "Custom kitchens",
              "Wardrobes & closets",
              "Tables & desks",
              "Outdoor furniture",
              "Furniture restoration",
              "Design & 3D",
              "Installation",
              "Repairs",
            ].map((srv) => (
              <label className="check" key={srv}>
                <input type="checkbox" checked={selectedServices.includes(srv)} onChange={() => toggleService(srv)} />
                {srv}
              </label>
            ))}
          </div>
          <div className="field" style={{ marginTop: 17 }}>
            <label htmlFor="otherServices">Additional service (optional)</label>
            <input id="otherServices" value={otherServices} onChange={(e) => setOtherServices(e.target.value)} placeholder="Enter another service" />
          </div>
        </section>

        <section className="section">
          <h2>4. Pricing & turnaround</h2>
          <p className="hint">Share an estimate. You can adjust this anytime.</p>
          <div className="field">
            <label htmlFor="price">Starting price (USD)</label>
            <input id="price" type="number" min="0" value={price} onChange={(e) => setPrice(e.target.value)} />
          </div>
          <div className="field">
            <label htmlFor="pricing">How do you price your work?</label>
            <select id="pricing" value={pricingModel} onChange={(e) => setPricingModel(e.target.value)}>
              <option>Custom quote</option>
              <option>Fixed price list</option>
              <option>Hourly rate</option>
              <option>Per project</option>
            </select>
          </div>
          <div className="field">
            <label htmlFor="time">Average turnaround time</label>
            <input id="time" value={leadTime} onChange={(e) => setLeadTime(e.target.value)} placeholder="e.g. 2–4 weeks" />
          </div>
        </section>

        <section className="section full">
          <h2>5. Portfolio — Your projects</h2>
          <p className="hint">Upload photos of completed work to help clients evaluate your style.</p>
          <div className="field">
            <label className="upload">
              <strong>＋ Upload project photos</strong>
              <span>You can select multiple images at once</span>
              <input
                type="file"
                accept="image/*"
                multiple
                onChange={(e) => setPortfolioFiles([...e.target.files].map((f) => f.name))}
              />
              {portfolioFiles.length > 0 && (
                <div>
                  {portfolioFiles.map((f) => (
                    <div key={f} style={{ marginTop: 5 }}>
                      ✓ {f}
                    </div>
                  ))}
                </div>
              )}
            </label>
          </div>
        </section>

        <section className="section">
          <h2>6. Service area</h2>
          <p className="hint">Let clients know where you work.</p>
          <div className="field">
            <label htmlFor="area">City and surroundings *</label>
            <input id="area" required value={area} onChange={(e) => setArea(e.target.value)} placeholder="e.g. Chicago & suburbs" />
          </div>
          <div className="field">
            <label htmlFor="radius">Travel radius</label>
            <select id="radius" value={radius} onChange={(e) => setRadius(e.target.value)}>
              <option>Up to 10 miles</option>
              <option>Up to 30 miles</option>
              <option>Up to 50 miles</option>
              <option>Statewide</option>
              <option>Nationwide</option>
            </select>
          </div>
        </section>

        <section className="section">
          <h2>7. Additional terms</h2>
          <p className="hint">Check what is included in your service.</p>
          <div className="checks">
            <label className="check">
              <input type="checkbox" checked={transport} onChange={(e) => setTransport(e.target.checked)} />
              Transport
            </label>
            <label className="check">
              <input type="checkbox" checked={installation} onChange={(e) => setInstallation(e.target.checked)} />
              Installation
            </label>
            <label className="check">
              <input type="checkbox" checked={acceptingOrders} onChange={(e) => setAcceptingOrders(e.target.checked)} />
              Accepting new requests
            </label>
          </div>
        </section>

        <div className="form-actions">
          <div className="note">Submitting will add your profile to the live PromptAndGet demo directory and open your profile preview.</div>
          <div style={{ display: "flex", gap: 9, flexWrap: "wrap" }}>
            <button type="button" className="btn btn-outline" onClick={onBackHome}>
              Cancel
            </button>
            <button type="submit" className="btn btn-primary">
              Create profile →
            </button>
          </div>
        </div>
      </form>
    </main>
  );
}