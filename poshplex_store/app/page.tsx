import React from "react";
import Link from "next/link";
import Image from "next/image";
import { Star } from "lucide-react";
import FeaturedReviewsCarousel from "./components/FeaturedReviewsCarousel";

async function getFeaturedProducts() {
  try {
    const res = await fetch(`${process.env.INTERNAL_API_URL || process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000"}/api/v1/catalog/products?is_featured=true&limit=18`, {
      next: { revalidate: 60 },
    });
    if (res.ok) {
      const data = await res.json();
      return data.results || data || [];
    }
  } catch (err) {
    console.error("Failed to fetch featured products:", err);
  }
  return [];
}

// NOTE: layout.tsx also fetches categories/tree — Next.js deduplicates same-URL fetches
// within a render pass, but we keep the same options so the cache entry is shared.
async function getCategories() {
  try {
    const res = await fetch(`${process.env.INTERNAL_API_URL || process.env.INTERNAL_API_URL || process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000"}/api/v1/catalog/categories/tree`, { next: { revalidate: 60 } });
    if (res.ok) {
      const data = await res.json();
      return Array.isArray(data) ? data : [];
    }
  } catch (err) {
    console.error("Failed to fetch categories:", err);
  }
  return [];
}

const formatPrice = (bdt: string | number) => {
  return `৳${Math.round(Number(bdt))}`;
};

async function getGeneralSettings() {
  try {
    const res = await fetch(`${process.env.INTERNAL_API_URL || process.env.INTERNAL_API_URL || process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000"}/api/v1/core/settings/general`, {
      next: { revalidate: 10 },
    });
    if (res.ok) {
      const data = await res.json();
      return data.value || null;
    }
  } catch (err) {
    console.error("Failed to fetch settings:", err);
  }
  return null;
}

const getPriceDisplay = (p: any): string => {
  const variants = p.variants?.filter((v: any) => v.is_active !== false);
  if (variants && variants.length > 0) {
    const prices = variants.map((v: any) => parseFloat(v.selling_price || v.price || 0));
    const min = Math.round(Math.min(...prices));
    const max = Math.round(Math.max(...prices));
    if (min === max) return `৳${min}`;
    return `৳${min} – ৳${max}`;
  }
  return formatPrice(p.price || p.base_price || 0);
};

export default async function Home() {
  // Run all three fetches in parallel — no waterfall
  const [products, categories, settings] = await Promise.all([
    getFeaturedProducts(),
    getCategories(),
    getGeneralSettings(),
  ]);

  const desktopBannerUrl =
    settings?.desktop_hero_banner_url
      ? `${settings.desktop_hero_banner_url}`
      : (settings?.banner_image_url ? `${settings.banner_image_url}` : null);

  const mobileBannerUrl =
    settings?.mobile_hero_banner_url
      ? `${settings.mobile_hero_banner_url}`
      : desktopBannerUrl;

  return (
    <div style={{ paddingBottom: 100 }}>
      {/* Hero Section */}
      {(desktopBannerUrl || mobileBannerUrl) && (
        <section className="hero-banner-section">
          {desktopBannerUrl && (
            <Image
              src={desktopBannerUrl}
              alt="Streetwear Hero Desktop"
              fill
              priority
              sizes="100vw"
              className="hide-on-mobile"
              style={{ objectFit: "cover" }}
              unoptimized
            />
          )}
          {(mobileBannerUrl || desktopBannerUrl) && (
            <img
              src={(mobileBannerUrl || desktopBannerUrl) as string}
              alt="Streetwear Hero Mobile"
              fetchPriority="high"
              className="hide-on-desktop hero-mobile-img"
              style={{
                width: "100%",
                maxWidth: "100%",
                height: "auto",
                display: "block",
              }}
            />
          )}
          <style dangerouslySetInnerHTML={{__html: `
            .hero-banner-section {
              position: relative;
              width: 100%;
              min-height: 70vh;
              overflow: hidden;
            }
            @media (max-width: 768px) {
              .hero-banner-section {
                min-height: 0 !important;
                height: auto !important;
                max-height: none !important;
                overflow: visible !important;
              }
              .hero-mobile-img {
                width: 100% !important;
                max-width: 100% !important;
                height: auto !important;
                max-height: none !important;
                object-fit: contain !important;
                display: block !important;
              }
            }
          `}} />
        </section>
      )}

      {/* Categories */}
      <section className="container" style={{ paddingTop: 80, paddingBottom: 40 }}>
        <h2
          style={{
            fontSize: 24,
            fontWeight: 800,
            textTransform: "uppercase",
            marginBottom: 32,
            letterSpacing: "1px",
            textAlign: "center",
          }}
        >
          Shop by Category
        </h2>
        <div
          className="home-categories-grid"
          style={{ ["--cat-count" as any]: Math.max(categories.length, 1) }}
        >
          {categories.map((cat: any) => {
            const isHighlighted = Boolean(cat.is_highlighted);
            const hlColor = cat.highlight_color || "#e11d48";
            const hlLabel = (cat.highlight_label || "").trim();
            return (
            <Link
              key={cat.id}
              href={`/catalog/${cat.slug}`}
              className="category-card-link"
              style={{
                textDecoration: "none",
                ...(isHighlighted ? { ["--hl-color" as any]: hlColor } : {}),
              }}
            >
              <div className="category-card-inner" style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 8 }}>
                <div className={`category-image-outer ${isHighlighted ? "cat-glow-parent-frame" : ""}`}>
                  <div
                    className="category-image-wrapper"
                    style={{
                      position: "relative",
                      background: "#f1f1f1",
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                      borderRadius: 4,
                      overflow: "hidden",
                      border: "1px solid #eaeaea",
                    }}
                  >
                    {cat.image ? (
                      <Image src={cat.image} alt="" fill sizes="(max-width: 768px) 25vw, 160px" priority unoptimized style={{ objectFit: "cover" }} />
                    ) : (
                      <span style={{ color: "#777", fontSize: 10, textTransform: "uppercase" }}>No Image</span>
                    )}
                    {isHighlighted && hlLabel && (
                      <span className="cat-glow-parent-chip">{hlLabel}</span>
                    )}
                  </div>
                </div>
                <span
                  className={`category-name-text ${isHighlighted ? "cat-glow-parent-title" : ""}`}
                  style={{
                    color: "var(--text-main)",
                    fontWeight: 700,
                    textTransform: "uppercase",
                    textAlign: "center",
                    letterSpacing: "0.5px"
                  }}
                >
                  {cat.name}
                </span>
              </div>
            </Link>
            );
          })}
        </div>
        <style dangerouslySetInnerHTML={{__html: `
          .home-categories-grid {
            display: flex;
            flex-wrap: wrap;
            justify-content: center;
            gap: 20px;
          }
          .category-image-outer {
            position: relative;
            width: auto;
          }
          .category-image-wrapper {
            width: 160px;
            height: 160px;
          }
          .category-name-text {
            font-size: 14px;
          }
          @media (max-width: 768px) {
            .home-categories-grid {
              display: grid;
              grid-template-columns: repeat(var(--cat-count, 4), minmax(0, 1fr));
              gap: clamp(4px, 1.8vw, 10px);
              width: 100%;
            }
            .category-card-link,
            .category-card-inner {
              min-width: 0;
              width: 100%;
            }
            .category-card-inner {
              gap: 5px !important;
            }
            .category-image-outer {
              width: 100% !important;
              min-width: 0;
              box-sizing: border-box;
            }
            .category-image-wrapper {
              width: 100%;
              aspect-ratio: 1/1;
              height: auto;
            }
            .category-name-text {
              font-size: clamp(7.5px, calc(12vw / var(--cat-count, 4)), 12px);
              line-height: 1.15;
              letter-spacing: 0.2px !important;
              max-width: 100%;
              overflow-wrap: anywhere;
              word-break: break-word;
            }
          }
        `}} />
      </section>

      {/* Featured Products */}
      <section className="container" style={{ padding: "40px 16px" }}>
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            marginBottom: 32,
          }}
        >
          <h2
            style={{
              fontSize: 24,
              fontWeight: 800,
              textTransform: "uppercase",
              letterSpacing: "1px",
            }}
          >
            Featured Drops
          </h2>
          <Link
            href="/catalog"
            style={{
              fontSize: 13,
              fontWeight: 700,
              color: "#111",
              textDecoration: "none",
              borderBottom: "2px solid #111",
              paddingBottom: 2,
            }}
          >
            VIEW ALL
          </Link>
        </div>

        <div className="product-grid">
          {products.slice(0, 18).map((product: any, i: number) => {
            const isGlowing = Boolean(product.is_glowing);
            const glowColor = product.glow_color || "#e11d48";
            const badgeText = (product.badge_text || "").trim();
            return (
            <div
              key={product.id}
              className={`product-card ${isGlowing ? "product-card-glow" : ""}`}
              style={{
                display: "flex",
                flexDirection: "column",
                ...(isGlowing || badgeText ? { ["--prod-glow" as any]: glowColor } : {}),
              }}
            >
              <Link href={`/product/${product.slug}`} style={{ flex: 1, textDecoration: "none", color: "inherit", display: "flex", flexDirection: "column" }}>
                <div
                  className="product-card-media-box"
                  style={{
                    background: "#f5f5f5",
                    aspectRatio: "3/4",
                    position: "relative",
                    marginBottom: 12,
                  }}
                >
                  <Image
                    src={
                      product.images?.[0]?.url ||
                      `https://placehold.co/400x500/eee/111?text=${product.name.replace(/ /g, "+")}`
                    }
                    alt={product.name}
                    fill
                    priority={i < 4}
                    unoptimized
                    sizes="(max-width: 768px) 50vw, (max-width: 1200px) 25vw, 240px"
                    style={{ objectFit: "cover" }}
                  />
                  {i < 2 && (
                    <div
                      style={{
                        position: "absolute",
                        top: 12,
                        left: 12,
                        background: "#111",
                        color: "#fff",
                        padding: "4px 8px",
                        fontSize: 10,
                        fontWeight: 800,
                        letterSpacing: "1px",
                      }}
                    >
                      NEW
                    </div>
                  )}
                  {badgeText && (
                    <div className="product-custom-badge">
                      <span className="product-custom-badge-dot" />
                      <span>{badgeText}</span>
                    </div>
                  )}
                </div>
                <div style={{ padding: "0 4px" }}>
                  {Boolean((product.rating_count && product.rating_count > 0) || (product.rating_average && product.rating_average > 0)) && (
                    <div style={{ display: "flex", alignItems: "center", gap: 3, marginBottom: 6 }}>
                      {[1, 2, 3, 4, 5].map((s) => (
                        <Star
                          key={s}
                          size={11}
                          fill={s <= Math.round(product.rating_average || product.rating || 0) ? "#111" : "none"}
                          color="#111"
                        />
                      ))}
                      <span style={{ fontSize: 11, fontWeight: 600, color: "#777", marginLeft: 2 }}>
                        ({product.rating_count || 1})
                      </span>
                    </div>
                  )}
                  <h3 style={{ fontSize: 14, fontWeight: 700, marginBottom: 8, lineHeight: 1.3, color: "#111" }}>
                    {product.name}
                  </h3>
                  <div
                    style={{ display: "flex", justifyContent: "space-between", alignItems: "center", color: "#111" }}
                  >
                    <span style={{ fontSize: 15, fontWeight: 800 }}>{getPriceDisplay(product)}</span>
                  </div>
                </div>
              </Link>
            </div>
            );
          })}
        </div>
      </section>

      {/* Reviews */}
      <section className="container" style={{ padding: "60px 0" }}>
        <h2
          style={{
            fontSize: 24,
            fontWeight: 800,
            textTransform: "uppercase",
            marginBottom: 32,
            letterSpacing: "1px",
            textAlign: "center",
          }}
        >
          Community Reviews
        </h2>
        <FeaturedReviewsCarousel />
      </section>
    </div>
  );
}
