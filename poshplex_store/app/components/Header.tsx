"use client";

import React, { useState, useEffect } from "react";
import Link from "next/link";
import Image from "next/image";
import { usePathname, useRouter } from "next/navigation";
import { Menu, X, Search, Heart, User } from "lucide-react";
import { HeaderCartCounter } from "./HeaderCartCounter";
import { useCart } from "../../context/CartContext";

export default function Header({
  categories = [],
  initialSettings = null,
}: {
  categories?: any[];
  initialSettings?: any;
}) {
  const { openCart } = useCart();
  const pathname = usePathname();
  const router = useRouter();
  const [isOpen, setIsOpen] = useState(false);
  const [hoveredCategory, setHoveredCategory] = useState<number | null>(null);

  const [headerSettings, setHeaderSettings] = useState<{
    tagline: string;
    animType: string;
    speedDesktop: number;
    speedTablet: number;
    speedMobile: number;
  }>({
    tagline: initialSettings?.site_tagline || "BE POSH WITH POSHPLEX",
    animType: initialSettings?.header_animation_type || "bounce",
    speedDesktop: initialSettings?.header_speed_desktop != null ? Number(initialSettings.header_speed_desktop) : 12,
    speedTablet: initialSettings?.header_speed_tablet != null ? Number(initialSettings.header_speed_tablet) : 10,
    speedMobile: initialSettings?.header_speed_mobile != null ? Number(initialSettings.header_speed_mobile) : 8,
  });

  const isCheckoutPage = pathname === "/checkout" || pathname?.startsWith("/checkout");
  const displayTagline = isCheckoutPage
    ? "FAST DELIVERY ALL OVER BANGLADESH"
    : headerSettings.tagline;

  useEffect(() => {
    let isMounted = true;
    const fetchGeneralSettings = async () => {
      try {
        const apiBase = process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000";
        const res = await fetch(`${apiBase}/api/v1/core/settings/general`);
        if (res.ok) {
          const data = await res.json();
          const val = data?.value || {};
          if (isMounted) {
            setHeaderSettings({
              tagline: val.site_tagline || "BE POSH WITH POSHPLEX",
              animType: val.header_animation_type || "bounce",
              speedDesktop: val.header_speed_desktop != null ? Number(val.header_speed_desktop) : 12,
              speedTablet: val.header_speed_tablet != null ? Number(val.header_speed_tablet) : 10,
              speedMobile: val.header_speed_mobile != null ? Number(val.header_speed_mobile) : 8,
            });
          }
        }
      } catch (err) {
        // Fallback already initialised
      }
    };
    fetchGeneralSettings();
    return () => { isMounted = false; };
  }, []);

  // Search states
  const [isSearchOpen, setIsSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [searchResults, setSearchResults] = useState<any[]>([]);
  const [isSearching, setIsSearching] = useState(false);
  const [wishlistCount, setWishlistCount] = useState(0);

  const toggleMenu = () => {
    setIsOpen(prev => {
      const nextState = !prev;
      if (nextState && typeof window !== 'undefined' && window.innerWidth <= 768) {
        window.scrollTo(0, 0);
      }
      return nextState;
    });
  };
  const closeMenu = () => setIsOpen(false);

  const isCategoryActive = (cat: any) => {
    if (!pathname) return false;
    const decodedPath = decodeURIComponent(pathname).toLowerCase();
    const catSlug = decodeURIComponent(cat.slug).toLowerCase();
    
    if (decodedPath === `/catalog/${catSlug}`) return true;
    
    if (cat.children && cat.children.length > 0) {
      return cat.children.some((child: any) => {
        const childSlug = decodeURIComponent(child.slug).toLowerCase();
        return decodedPath === `/catalog/${childSlug}`;
      });
    }
    return false;
  };

  // Close menus on route change
  useEffect(() => {
    setHoveredCategory(null);
    setIsOpen(false);
  }, [pathname]);

  useEffect(() => {
    const handleToggle = () => {
      setIsOpen(prev => {
        const nextState = !prev;
        if (nextState && typeof window !== 'undefined' && window.innerWidth <= 768) {
          window.scrollTo(0, 0);
        }
        return nextState;
      });
    };
    const handleClose = () => setIsOpen(false);
    document.addEventListener("toggle-mobile-menu", handleToggle);
    document.addEventListener("close-mobile-menu", handleClose);
    return () => {
      document.removeEventListener("toggle-mobile-menu", handleToggle);
      document.removeEventListener("close-mobile-menu", handleClose);
    };
  }, []);

  useEffect(() => {
    document.dispatchEvent(new CustomEvent("mobile-menu-state", { detail: { isOpen } }));
  }, [isOpen]);

  useEffect(() => {
    const updateWishlistCount = () => {
      try {
        const stored = localStorage.getItem("wishlist");
        if (stored) {
          const list = JSON.parse(stored);
          setWishlistCount(Array.isArray(list) ? list.length : 0);
        } else {
          setWishlistCount(0);
        }
      } catch (e) {
        setWishlistCount(0);
      }
    };
    updateWishlistCount();
    window.addEventListener("wishlist_updated", updateWishlistCount);
    window.addEventListener("storage", (e) => {
      if (e.key === "wishlist") updateWishlistCount();
    });
    return () => {
      window.removeEventListener("wishlist_updated", updateWishlistCount);
      window.removeEventListener("storage", updateWishlistCount);
    };
  }, []);

  // Prevent body scroll when menu is open
  useEffect(() => {
    if (isOpen && typeof window !== "undefined" && window.matchMedia("(max-width: 768px)").matches) {
      document.body.style.overflow = "hidden";
    } else {
      document.body.style.overflow = "";
    }
    return () => {
      document.body.style.overflow = "";
    };
  }, [isOpen]);

  // Close category mobile menu when clicking outside
  useEffect(() => {
    const handleOutsideClick = (e: MouseEvent) => {
      if (typeof window !== "undefined" && window.matchMedia("(max-width: 768px)").matches) {
        if (isOpen) {
          const target = e.target as HTMLElement;
          const isCategoryToggle = target.closest(".category-toggle-btn") || target.closest(".mobile-menu-btn");
          if (!target.closest('.mobile-menu-overlay') && !isCategoryToggle) {
            setIsOpen(false);
          }
        }
      }
    };
    document.addEventListener("mousedown", handleOutsideClick);
    return () => document.removeEventListener("mousedown", handleOutsideClick);
  }, [isOpen]);

  useEffect(() => {
    const fetchSearchResults = async () => {
      if (!searchQuery.trim()) {
        setSearchResults([]);
        setIsSearching(false);
        return;
      }
      setIsSearching(true);
      try {
        const res = await fetch(`${process.env.INTERNAL_API_URL || process.env.INTERNAL_API_URL || process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000"}/api/v1/catalog/products?search=${encodeURIComponent(searchQuery)}&limit=5`);
        if (res.ok) {
          const data = await res.json();
          setSearchResults(data.results || []);
        }
      } catch (err) {
        console.error("Search failed", err);
      } finally {
        setIsSearching(false);
      }
    };

    const debounceTimer = setTimeout(fetchSearchResults, 300);
    return () => clearTimeout(debounceTimer);
  }, [searchQuery]);

  return (
    <header className={`street-header ${isOpen ? "menu-open" : ""}`}>
      {/* Top Animated Announcement Bar */}
      <div
        className="posh-announcement-bar"
        style={{
          background: "#111116",
          color: "#ffffff",
          fontSize: 10,
          fontWeight: 800,
          textTransform: "uppercase",
          letterSpacing: "1.5px",
          padding: "6px 0",
          overflow: "hidden",
          position: "relative",
          width: "100%",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          ["--header-speed-desktop" as any]: `${headerSettings.speedDesktop}s`,
          ["--header-speed-tablet" as any]: `${headerSettings.speedTablet}s`,
          ["--header-speed-mobile" as any]: `${headerSettings.speedMobile}s`,
        }}
      >
        <div
          className={`posh-announcement-inner ${
            headerSettings.animType === "continuous"
              ? "posh-anim-continuous"
              : headerSettings.animType === "ticker"
              ? "posh-anim-ticker"
              : "posh-anim-bounce"
          }`}
        >
          {headerSettings.animType === "ticker" ? (
            <div style={{ display: "inline-flex", alignItems: "center", gap: 32, paddingRight: 32 }}>
              <span>{displayTagline}</span>
              <span style={{ opacity: 0.5 }}>•</span>
              <span>{displayTagline}</span>
              <span style={{ opacity: 0.5 }}>•</span>
              <span>{displayTagline}</span>
              <span style={{ opacity: 0.5 }}>•</span>
              <span>{displayTagline}</span>
              <span style={{ opacity: 0.5 }}>•</span>
            </div>
          ) : (
            <span>{displayTagline}</span>
          )}
        </div>
      </div>
      <div className="header-main-nav-container" style={pathname === "/checkout" || pathname?.startsWith("/checkout") ? { justifyContent: "center" } : undefined}>
        
        {/* Left: Mobile Hamburger / Desktop hidden */}
        {!(pathname === "/checkout" || pathname?.startsWith("/checkout")) && (
          <div className="mobile-menu-btn" style={{ display: "none" }}>
            <button 
              suppressHydrationWarning
              onClick={toggleMenu}
              aria-label="Toggle mobile menu"
              style={{ 
                background: "transparent", 
                border: "none", 
                color: "var(--text-main)", 
                cursor: "pointer", 
                display: "flex", 
                alignItems: "center",
                padding: 0
              }}
            >
              {isOpen ? <X size={24} /> : <Menu size={24} />}
            </button>
          </div>
        )}

        {/* Center-Left Logo */}
        {pathname === "/checkout" || pathname?.startsWith("/checkout") ? (
          <span 
            className="header-logo-link"
            style={{ 
              fontSize: 24, 
              fontWeight: 900, 
              color: "var(--text-main)", 
              letterSpacing: "-1.5px",
              cursor: "default",
              userSelect: "none"
            }}
          >
            POSHPLEX
          </span>
        ) : (
          <Link 
            href="/" 
            onClick={closeMenu}
            className="header-logo-link"
            style={{ 
              fontSize: 24, 
              fontWeight: 900, 
              color: "var(--text-main)", 
              textDecoration: "none", 
              letterSpacing: "-1.5px" 
            }}
          >
            POSHPLEX
          </Link>
        )}
        
        {/* Center: Desktop Navigation Menu */}
        {!(pathname === "/checkout" || pathname?.startsWith("/checkout")) && (
        <nav className="desktop-nav">
          {categories.map((cat: any) => {
            const isActive = isCategoryActive(cat);
            const isCatalogPage = pathname && pathname.startsWith("/catalog");
            const isHighlighted = Boolean(cat.is_highlighted);
            const hlColor = cat.highlight_color || "#e11d48";
            const hlLabel = (cat.highlight_label || "").trim();
            const parentHlStyle = isHighlighted ? { ["--hl-color" as any]: hlColor } : undefined;

            if (isCatalogPage) {
              return (
                <Link 
                  key={cat.id}
                  href={`/catalog/${cat.slug}`}
                  className={`header-nav-tab ${isActive ? "active" : ""} ${isHighlighted ? "nav-cat-glow-parent" : ""}`}
                  style={parentHlStyle}
                >
                  {isHighlighted && <span className="nav-cat-dot" />}
                  {cat.name}
                  {isHighlighted && hlLabel && <span className="nav-cat-micro-label">{hlLabel}</span>}
                </Link>
              );
            } else {
              return (
                <div 
                  key={cat.id} 
                  onMouseEnter={() => setHoveredCategory(cat.id)}
                  onMouseLeave={() => setHoveredCategory(null)}
                  className={`header-nav-tab ${isActive ? "active" : ""} ${isHighlighted ? "nav-cat-glow-parent" : ""}`}
                  style={{ cursor: "pointer", ...(parentHlStyle || {}) }}
                >
                  <Link 
                    href={`/catalog/${cat.slug}`} 
                    style={{ 
                      color: "inherit", 
                      textDecoration: "none", 
                      display: "flex", 
                      alignItems: "center", 
                      height: "100%", 
                      width: "100%", 
                      justifyContent: "center",
                      whiteSpace: "nowrap"
                    }}
                  >
                    {isHighlighted && <span className="nav-cat-dot" />}
                    {cat.name}
                    {isHighlighted && hlLabel && <span className="nav-cat-micro-label">{hlLabel}</span>}
                  </Link>
                  
                  {/* Megamenu dropdown */}
                  {hoveredCategory === cat.id && cat.children && cat.children.length > 0 && (
                    <div style={{
                      position: "absolute",
                      top: "100%",
                      left: "50%",
                      transform: "translateX(-50%)",
                      paddingTop: 0,
                      zIndex: 100,
                    }}>
                      <div style={{
                        background: "var(--bg-primary, #ffffff)",
                        border: "1px solid var(--border-glass, #eaeaea)",
                        padding: "32px",
                        display: "flex",
                        flexDirection: "column",
                        alignItems: "center",
                        gap: 32,
                        boxShadow: "0 20px 40px rgba(0,0,0,0.08)",
                        borderRadius: "8px",
                        whiteSpace: "nowrap"
                      }}>
                      <div style={{ display: "flex", gap: 24, justifyContent: "center" }}>
                        {cat.children.map((child: any) => {
                          const childHl = Boolean(child.is_highlighted);
                          const childColor = child.highlight_color || "#e11d48";
                          const childLabel = (child.highlight_label || "").trim();
                          return (
                          <Link 
                            key={child.id} 
                            href={`/catalog/${child.slug}`}
                            className={childHl ? "subcat-glow-child" : ""}
                            style={{
                              display: "flex",
                              flexDirection: "column",
                              alignItems: "center",
                              gap: 12,
                              textDecoration: "none",
                              ...(childHl ? { ["--hl-color" as any]: childColor } : {}),
                            }}
                          >
                            <div
                              className={childHl ? "subcat-glow-child-thumb" : ""}
                              style={{
                                width: 140,
                                height: 140,
                                position: "relative",
                                borderRadius: 8,
                                overflow: "hidden",
                                background: "#f7f7f7",
                                display: "flex",
                                alignItems: "center",
                                justifyContent: "center",
                                border: "1px solid #f0f0f0"
                              }}
                            >
                              {child.image ? (
                                <Image unoptimized={true} src={child.image} alt={child.name} fill sizes="140px" style={{ objectFit: "cover" }} />
                              ) : (
                                <span style={{ color: "#777", fontSize: 10, textTransform: "uppercase" }}>No Image</span>
                              )}
                              {childHl && childLabel && (
                                <span className="subcat-glow-ribbon">{childLabel}</span>
                              )}
                            </div>
                            <span style={{
                              color: childHl ? childColor : "var(--text-main, #333)",
                              fontSize: 12,
                              fontWeight: childHl ? 800 : 600,
                              textTransform: "uppercase",
                              letterSpacing: "1px"
                            }}>
                              {child.name}
                            </span>
                          </Link>
                          );
                        })}
                      </div>
                      
                      <Link 
                        href={`/catalog/${cat.slug}`}
                        style={{
                          background: "#2d2d2d",
                          color: "#ffffff",
                          padding: "12px 32px",
                          fontSize: 12,
                          fontWeight: 700,
                          letterSpacing: "1px",
                          textTransform: "uppercase",
                          textDecoration: "none",
                          display: "flex",
                          alignItems: "center",
                          gap: 8,
                          transition: "background 0.2s"
                        }}
                        onMouseEnter={(e) => (e.currentTarget.style.background = "#1a1a1a")}
                        onMouseLeave={(e) => (e.currentTarget.style.background = "#2d2d2d")}
                      >
                        VIEW ALL {cat.name} <span>&rarr;</span>
                      </Link>
                    </div>
                    </div>
                  )}
                </div>
              );
            }
          })}
        </nav>
        )}
        
        {/* Right Utility Actions */}
        {!(pathname === "/checkout" || pathname?.startsWith("/checkout")) && (
        <div className="header-right-utils" style={{ display: "flex", alignItems: "center", gap: 16 }}>
          <div style={{ position: "relative", display: "flex", alignItems: "center" }}>
            {isSearchOpen && (
              <input 
                type="text" 
                placeholder="Search..." 
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && searchQuery.trim() !== '') {
                    setIsSearchOpen(false);
                    router.push(`/catalog?q=${encodeURIComponent(searchQuery.trim())}`);
                  }
                }}
                autoFocus
                style={{
                  background: "transparent",
                  border: "none",
                  borderBottom: "1px solid var(--text-main)",
                  color: "var(--text-main)",
                  outline: "none",
                  padding: "4px 8px",
                  fontSize: 12,
                  width: 150,
                  marginRight: 8
                }}
              />
            )}

            {isSearchOpen && searchQuery.trim() !== "" && (
              <button
                suppressHydrationWarning
                onClick={() => {
                  setIsSearchOpen(false);
                  router.push(`/catalog?q=${encodeURIComponent(searchQuery.trim())}`);
                }}
                aria-label="Submit Search"
                style={{ background: "transparent", border: "none", color: "var(--text-main)", cursor: "pointer", display: "flex", alignItems: "center", padding: 0, marginRight: 8 }}
                title="Go to Search Results"
              >
                <Search size={14} />
              </button>
            )}

            <button 
              suppressHydrationWarning
              onClick={() => {
                setIsOpen(false);
                setIsSearchOpen(!isSearchOpen);
                if (isSearchOpen) setSearchQuery("");
              }} 
              aria-label="Toggle Search"
              style={{ background: "transparent", border: "none", color: "var(--text-main)", cursor: "pointer", display: "flex", alignItems: "center", padding: 0 }}
            >
              {isSearchOpen ? <X size={18} /> : <Search size={18} />}
            </button>

            {/* Search Results Dropdown */}
            {isSearchOpen && searchQuery.trim() !== "" && (
              <div style={{
                position: "absolute",
                top: "100%",
                right: 0,
                marginTop: 16,
                width: 300,
                background: "var(--bg-secondary)",
                border: "1px solid var(--border-glass)",
                borderRadius: 12,
                padding: 16,
                zIndex: 100,
                boxShadow: "0 10px 30px rgba(0,0,0,0.5)"
              }}>
                <h4 style={{ fontSize: 10, color: "var(--text-muted)", textTransform: "uppercase", marginBottom: 12, fontWeight: 700 }}>Search Results</h4>
                {isSearching ? (
                  <div style={{ fontSize: 12, color: "var(--text-muted)", textAlign: "center", padding: "20px 0" }}>Searching...</div>
                ) : searchResults.length > 0 ? (
                  <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
                    {searchResults.map(product => {
                      const mainImage = product.images?.find((img: any) => img.is_main) || product.images?.[0];
                      return (
                        <Link 
                          key={product.id} 
                          href={`/product/${product.slug}`}
                          onClick={() => { setIsSearchOpen(false); setSearchQuery(""); }}
                          style={{ display: "flex", gap: 12, alignItems: "center", textDecoration: "none" }}
                        >
                          <div style={{ width: 40, height: 40, position: "relative", borderRadius: 6, overflow: "hidden", background: "#222" }}>
                            {mainImage && <Image unoptimized={true} src={mainImage.url} alt={product.name} fill sizes="40px" style={{ objectFit: "cover" }} />}
                          </div>
                          <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                            <span style={{ fontSize: 12, fontWeight: 700, color: "var(--text-main)", display: "-webkit-box", WebkitLineClamp: 1, WebkitBoxOrient: "vertical", overflow: "hidden" }}>{product.name}</span>
                            <span style={{ fontSize: 11, color: "var(--text-muted)" }}>৳{Math.round(product.price || product.base_price)}</span>
                          </div>
                        </Link>
                      );
                    })}
                  </div>
                ) : (
                  <div style={{ fontSize: 12, color: "var(--text-muted)", textAlign: "center", padding: "20px 0" }}>No products found.</div>
                )}
              </div>
            )}
          </div>
          <Link href="/wishlist" onClick={closeMenu} aria-label="View Wishlist" style={{ background: "transparent", border: "none", color: "var(--text-main)", cursor: "pointer", display: "flex", alignItems: "center", padding: 0, position: "relative" }}>
            <Heart size={18} fill={wishlistCount > 0 ? "#e11d48" : "none"} color={wishlistCount > 0 ? "#e11d48" : "currentColor"} />
            {wishlistCount > 0 && (
              <div style={{ position: "absolute", top: -8, right: -10, background: "#e11d48", color: "#fff", fontSize: 9, fontWeight: 700, height: 16, minWidth: 16, display: "flex", alignItems: "center", justifyContent: "center", borderRadius: 8, padding: "0 4px" }}>
                {wishlistCount}
              </div>
            )}
          </Link>
          <Link href="/profile" className="desktop-only-icon" onClick={closeMenu} style={{ color: "var(--text-main)", display: "flex", alignItems: "center" }}>
            <User size={18} />
          </Link>
          
          {/* Cart Shopping Bag Indicator */}
          <div className="desktop-only-icon" onClick={closeMenu}>
            <HeaderCartCounter />
          </div>
        </div>
        )}
      </div>

      {/* Mobile/Tablet Dropdown Drawer Overlay */}
      {isOpen && (
        <div 
          className="mobile-menu-overlay"
          onClick={(e) => {
            if (e.target === e.currentTarget) {
              setIsOpen(false);
            }
          }}
        >
          {categories.map((cat: any) => {
            const isHighlighted = Boolean(cat.is_highlighted);
            const hlColor = cat.highlight_color || "#e11d48";
            const hlLabel = (cat.highlight_label || "").trim();
            return (
            <div key={cat.id} className="mobile-menu-category-block">
              {/* Category Main Header Link (Editorial Left Energy Rail when highlighted) */}
              <Link 
                href={`/catalog/${cat.slug}`} 
                onClick={closeMenu}
                className={`mobile-category-title-link ${isHighlighted ? "mob-cat-glow-parent" : ""}`}
                style={isHighlighted ? { ["--hl-color" as any]: hlColor } : undefined}
              >
                {isHighlighted && <span className="nav-cat-dot" style={{ marginRight: 0 }} />}
                <span>{cat.name}</span>
                {isHighlighted && hlLabel && <span className="nav-cat-micro-label">{hlLabel}</span>}
              </Link>
              
              {/* Single row of Subcategories with Images (Prism Shimmer when highlighted — distinct from parent) */}
              {cat.children && cat.children.length > 0 && (
                <div className="mobile-menu-subcategories">
                  {cat.children.map((child: any) => {
                    const childHl = Boolean(child.is_highlighted);
                    const childColor = child.highlight_color || "#e11d48";
                    const childLabel = (child.highlight_label || "").trim();
                    return (
                    <Link
                      key={child.id}
                      href={`/catalog/${child.slug}`}
                      onClick={closeMenu}
                      className={`mobile-subcategory-item ${childHl ? "mob-subcat-glow-child" : ""}`}
                      style={childHl ? { ["--hl-color" as any]: childColor } : undefined}
                    >
                      <div className="mobile-subcategory-thumb">
                        {child.image ? (
                          <Image 
                            unoptimized={true} 
                            src={child.image} 
                            alt={child.name} 
                            fill 
                            sizes="72px" 
                            style={{ objectFit: "cover" }} 
                          />
                        ) : (
                          <span style={{ color: "#666", fontSize: 8, textTransform: "uppercase", fontWeight: 700 }}>Street</span>
                        )}
                        {childHl && childLabel && (
                          <span className="subcat-glow-ribbon" style={{ fontSize: 6.5, padding: "1px 4px", bottom: 3, left: 3 }}>
                            {childLabel}
                          </span>
                        )}
                      </div>
                      <span className="mobile-subcategory-label">
                        {child.name}
                      </span>
                    </Link>
                    );
                  })}
                </div>
              )}
            </div>
            );
          })}
        </div>
      )}

      <style dangerouslySetInnerHTML={{ __html: `
        .header-main-nav-container {
          height: 72px;
          padding: 0 24px !important;
          display: flex;
          align-items: center;
          justify-content: space-between;
          position: relative;
          width: 100% !important;
          max-width: 100% !important;
          margin: 0;
          box-sizing: border-box;
        }

        .header-logo-link {
          display: flex;
          align-items: center;
          flex-shrink: 0;
        }
        
        .desktop-nav {
          display: flex;
          gap: 6px;
          align-self: stretch;
          height: 100%;
          align-items: center;
          justify-content: center;
          flex: 1;
          margin: 0 16px;
          flex-wrap: nowrap;
        }

        .header-nav-tab {
          position: relative;
          display: flex;
          align-items: center;
          height: 100%;
          padding: 0 12px;
          color: var(--text-main);
          text-decoration: none;
          font-size: 13px;
          font-weight: 700;
          letter-spacing: 0.8px;
          text-transform: uppercase;
          transition: all 0.2s ease;
          cursor: pointer;
          white-space: nowrap;
          flex-shrink: 0;
        }

        @media (min-width: 1280px) {
          .header-main-nav-container {
            padding: 0 32px !important;
          }
          .desktop-nav {
            gap: 8px;
            margin: 0 24px;
          }
          .header-nav-tab {
            padding: 0 14px;
          }
        }

        .header-nav-tab:hover {
          color: var(--text-main);
          background: rgba(255, 255, 255, 0.04);
        }

        .header-nav-tab.active {
          background: #2f2f2f !important;
          color: #ffffff !important;
          border-top-left-radius: 8px;
          border-top-right-radius: 8px;
          margin-top: 6px;
          margin-bottom: -1px;
          height: calc(100% - 5px);
          z-index: 2;
        }

        .header-right-utils {
          display: flex;
          align-items: center;
          gap: 16px;
          flex-shrink: 0;
        }

        @media (min-width: 769px) {
          .mobile-menu-overlay {
            position: fixed;
            top: 74px;
            left: 0;
            width: 100%;
            max-height: calc(100vh - 74px);
            background-color: rgba(10, 10, 12, 0.98);
            backdrop-filter: blur(16px);
            z-index: 99;
            display: flex;
            flex-direction: column;
            gap: 16px;
            padding: 24px 32px;
            overflow-y: auto;
          }
        }

        @media (max-width: 768px) {
          .street-header.menu-open {
            z-index: 99998 !important;
          }
          .header-main-nav-container {
            min-height: 48px !important;
            height: 48px !important;
            padding: 6px 16px !important;
          }
          .header-right-utils {
            order: -1;
          }
          .header-logo-link {
            order: 0;
            font-size: 20px !important;
          }
          .mobile-menu-btn {
            order: 1;
            display: flex !important;
          }
          .mobile-menu-overlay {
            position: fixed !important;
            top: 74px !important;
            bottom: 52px !important;
            left: 0 !important;
            right: 0 !important;
            width: 100% !important;
            height: auto !important;
            max-height: calc(100dvh - 74px - 52px) !important;
            background-color: rgba(10, 10, 12, 0.98) !important;
            backdrop-filter: blur(16px) !important;
            -webkit-backdrop-filter: blur(16px) !important;
            z-index: 99990 !important;
            display: flex !important;
            flex-direction: column !important;
            justify-content: space-evenly !important;
            gap: clamp(2px, 0.8vh, 6px) !important;
            padding: clamp(6px, 1.2vh, 10px) clamp(10px, 3vw, 16px) !important;
            overflow-y: auto !important;
            overflow-x: hidden !important;
            scrollbar-width: none !important;
            box-sizing: border-box !important;
            animation: slideIn 0.25s ease !important;
          }
          .mobile-menu-overlay::-webkit-scrollbar {
            display: none !important;
          }
          .mobile-menu-category-block {
            display: flex !important;
            flex-direction: column !important;
            gap: clamp(2px, 0.4vh, 4px) !important;
            width: 100% !important;
            flex-shrink: 0 !important;
          }
          .mobile-category-title-link {
            color: #ffffff !important;
            text-decoration: none !important;
            font-size: clamp(10px, 1.3vh, 12px) !important;
            font-weight: 800 !important;
            letter-spacing: 1.5px !important;
            text-transform: uppercase !important;
            border-bottom: 1px solid rgba(255, 255, 255, 0.1) !important;
            padding-bottom: 2px !important;
            text-align: right !important;
            display: block !important;
            width: 100% !important;
            line-height: 1.2 !important;
          }
          .mobile-menu-subcategories {
            display: flex !important;
            flex-wrap: nowrap !important;
            justify-content: flex-end !important;
            align-items: flex-start !important;
            gap: clamp(4px, 1.4vw, 7px) !important;
            width: 100% !important;
            overflow-x: auto !important;
            scrollbar-width: none !important;
            -webkit-overflow-scrolling: touch !important;
            padding: 1px 0 !important;
          }
          .mobile-menu-subcategories::-webkit-scrollbar {
            display: none !important;
          }
          .mobile-subcategory-item {
            display: flex !important;
            flex-direction: column !important;
            align-items: center !important;
            gap: clamp(2px, 0.4vh, 3px) !important;
            text-decoration: none !important;
            flex: 0 0 auto !important;
            width: clamp(42px, calc((100% - 30px) / 6), 56px) !important;
            max-width: 56px !important;
          }
          .mobile-subcategory-thumb {
            width: 100% !important;
            aspect-ratio: 1 / 1 !important;
            border-radius: 4px !important;
            overflow: hidden !important;
            background: #222 !important;
            display: flex !important;
            align-items: center !important;
            justify-content: center !important;
            border: 1px solid rgba(255, 255, 255, 0.15) !important;
            position: relative !important;
          }
          .mobile-subcategory-label {
            color: #ccc !important;
            font-size: clamp(7px, 1.8vw, 8px) !important;
            font-weight: 700 !important;
            text-transform: uppercase !important;
            text-align: center !important;
            white-space: normal !important;
            display: -webkit-box !important;
            -webkit-line-clamp: 2 !important;
            -webkit-box-orient: vertical !important;
            overflow: hidden !important;
            text-overflow: ellipsis !important;
            line-height: 1.15 !important;
            width: 100% !important;
          }
        }

        /* ── Top Header Announcement Bar Animation ── */
        .posh-announcement-bar {
          --header-speed: var(--header-speed-desktop, 12s);
        }
        @media (max-width: 1024px) {
          .posh-announcement-bar {
            --header-speed: var(--header-speed-tablet, 10s);
          }
        }
        @media (max-width: 768px) {
          .posh-announcement-bar {
            --header-speed: var(--header-speed-mobile, 8s);
          }
        }

        .posh-announcement-inner {
          display: inline-block;
          white-space: nowrap;
          will-change: transform;
        }

        .posh-announcement-bar:hover .posh-announcement-inner {
          animation-play-state: paused;
        }

        /* Ping-Pong Bounce: starts at right, travels across to left, then smoothly returns to right */
        .posh-anim-bounce {
          animation: poshMarqueeBounce var(--header-speed, 12s) ease-in-out infinite alternate;
        }

        @keyframes poshMarqueeBounce {
          0% {
            transform: translateX(38vw);
          }
          100% {
            transform: translateX(-38vw);
          }
        }

        @media (max-width: 768px) {
          @keyframes poshMarqueeBounce {
            0% {
              transform: translateX(32vw);
            }
            100% {
              transform: translateX(-32vw);
            }
          }
        }

        /* Continuous Marquee: enters from right, scrolls to left, loops continuously */
        .posh-anim-continuous {
          animation: poshMarqueeContinuous var(--header-speed, 12s) linear infinite;
        }

        @keyframes poshMarqueeContinuous {
          0% {
            transform: translateX(100vw);
          }
          100% {
            transform: translateX(-100%);
          }
        }

        /* Seamless Multi-Item Ticker */
        .posh-anim-ticker {
          display: inline-flex;
          animation: poshMarqueeTicker var(--header-speed, 12s) linear infinite;
        }

        @keyframes poshMarqueeTicker {
          0% {
            transform: translateX(0);
          }
          100% {
            transform: translateX(-50%);
          }
        }
      ` }} />
    </header>
  );
}
