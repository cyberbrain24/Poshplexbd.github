"use client";

import React, { useState, useEffect, useCallback } from "react";
import dynamic from "next/dynamic";
import Image from "next/image";
import { useRouter } from "next/navigation";

const ProductReviews = dynamic(() => import('./ProductReviews'), { loading: () => <p style={{fontSize: 13, textAlign: 'center', padding: '20px 0', color: '#888'}}>Loading reviews...</p>, ssr: false });
import Link from "next/link";
import { Heart, Star, ChevronDown, ChevronUp, Minus, Plus, Camera, X, Send, ChevronLeft, ChevronRight, Ruler, Sparkles, Play } from "lucide-react";
import { toast } from 'react-hot-toast';
import { fetchWithAuth } from "../../utils/fetchWithAuth";
import { useCart } from "../../../context/CartContext";
import { useMusic } from "../../../context/MusicContext";
import ProductCard from "../../components/ProductCard";
import CommunityReviewsSection from "../../components/CommunityReviewsSection";
import BuyMoreAndSave from "./BuyMoreAndSave";
import SizeChartModal from "./SizeChartModal";
// [TEMPORARY DISCONNECT] AI Fit Check module temporarily disconnected
// import VirtualTryOnModal from "../../components/VirtualTryOnModal";
// import { useFitCheckConfig } from "../../hooks/useFitCheckConfig";
import * as fpixel from "../../../lib/fpixel";

const formatBDT = (n: string | number) => `৳${Math.round(Number(n))}`;

/* ─── colour name → hex map ─────────────────────────── */
const COLOR_HEX: Record<string, string> = {
  black: "#111111", white: "#f5f5f5", grey: "#888888", gray: "#888888",
  red: "#e11d48", blue: "#2563eb", green: "#16a34a", navy: "#1e3a5f",
  cream: "#f0e8d0", coffee: "#6f4e37", maroon: "#800000", olive: "#708238",
  brown: "#7c4a1e", beige: "#f5e6c8", pink: "#f472b6", yellow: "#fbbf24",
  orange: "#f97316", purple: "#9333ea",
};
const toHex = (name: string) =>
  COLOR_HEX[name.toLowerCase()] || "#555555";

const getAttributeWeight = (k: string, initialAttributes?: any[]) => {
  const attr = initialAttributes?.find((a: any) => a.code === k);
  if (attr && typeof attr.listing_order === 'number') {
    return attr.listing_order;
  }
  const lower = k.toLowerCase();
  if (lower.includes('color') || lower.includes('colour')) return 990;
  if (lower.includes('size')) return 991;
  return 999;
};

/* ─── accordion ─────────────────────────────────────── */
type AccordionSection = "description" | "sizeGuide" | "care" | "reviews";


export default function ProductDetailClient({ 
  product, 
  initialReviews = [], 
  initialRelatedProducts = [],
  initialAttributes = []
}: { 
  product: any, 
  initialReviews?: any[], 
  initialRelatedProducts?: any[],
  initialAttributes?: any[]
}) {
  const router = useRouter();
  const { addToCart } = useCart();
  const { pauseForVideo, resumeAfterVideo } = useMusic();

  /* variant state */
  const [selectedAttributes, setSelectedAttributes] = useState<Record<string, string>>({});
  const [quantity, setQuantity] = useState(1);
  const [wishlisted, setWishlisted] = useState(false);
  const [activeImageIdx, setActiveImageIdx] = useState(0);

  /* size chart modal state */
  const [showSizeChartModal, setShowSizeChartModal] = useState(false);
  /* virtual fit check modal state (temporarily disconnected) */
  // const [showVirtualFitModal, setShowVirtualFitModal] = useState(false);
  // const { isFitCheckActive } = useFitCheckConfig();
  const isFitCheckActive = false;
  const setShowVirtualFitModal = (_val: boolean) => {};

  /* bundle offer state */
  const [bundleData, setBundleData] = useState<any>({
    isBundle: false,
    tier: null,
    items: [],
    isComplete: true,
    totalPrice: 0,
    originalTotal: 0,
    savings: 0,
    freeDelivery: false
  });

  useEffect(() => {
    if (product) {
      const catalogId = product.sku || `PROD-${product.id}`;
      const priceVal = parseFloat(product.selling_price || product.price || product.base_price || 0);

      const fireViewContent = () => {
        const fbc = fpixel.getOrCreateFbc();
        fpixel.trackEvent("ViewContent", {
          content_name: product.name,
          content_ids: [catalogId],
          content_type: "product",
          value: priceVal,
          currency: "BDT",
          contents: [{
            id: catalogId,
            quantity: 1,
            item_price: priceVal
          }]
        }, fbc ? { fbc } : {});
      };

      if (typeof window !== "undefined" && "requestIdleCallback" in window) {
        window.requestIdleCallback(fireViewContent);
      } else {
        setTimeout(fireViewContent, 1000);
      }
    }
  }, [product]);

  useEffect(() => {
    const handleOpenFitCheck = () => {
      if (isFitCheckActive) {
        setShowVirtualFitModal(true);
      }
    };
    document.addEventListener("open-ai-fit-check", handleOpenFitCheck);
    return () => {
      document.removeEventListener("open-ai-fit-check", handleOpenFitCheck);
    };
  }, [isFitCheckActive]);

  useEffect(() => {
    if (typeof window !== "undefined") {
      const stored = localStorage.getItem("wishlist");
      if (stored) {
        try {
          const list = JSON.parse(stored);
          if (Array.isArray(list) && list.includes(product.id)) {
            setWishlisted(true);
          }
        } catch (e) { }
      }
    }
  }, [product.id]);

  const handleWishlistToggle = () => {
    setWishlisted(prev => {
      const next = !prev;
      if (typeof window !== "undefined") {
        const stored = localStorage.getItem("wishlist");
        let list: any[] = [];
        if (stored) {
          try {
            list = JSON.parse(stored);
            if (!Array.isArray(list)) list = [];
          } catch (e) {
            list = [];
          }
        }
        if (next) {
          if (!list.includes(product.id)) list.push(product.id);
        } else {
          list = list.filter(id => id !== product.id);
        }
        localStorage.setItem("wishlist", JSON.stringify(list));
        window.dispatchEvent(new Event("wishlist_updated"));
      }
      return next;
    });
  };

  /* accordion: only one open at a time, like poshplexbd */
  const [openSection, setOpenSection] = useState<AccordionSection | null>(null);
  const toggleSection = (s: AccordionSection) =>
    setOpenSection((prev) => (prev === s ? null : s));

  /* active gallery image (desktop: vertical stack — click to zoom) */
  const [lightboxUrl, setLightboxUrl] = useState<string | null>(null);

  /* reviews count for accordion badge */
  const [reviewCount, setReviewCount] = useState(initialReviews.length || product.rating_count || 0);

  const [relatedProducts, setRelatedProducts] = useState<any[]>(initialRelatedProducts);
  const [isRelatedLoading, setIsRelatedLoading] = useState(false);

  /* ── variant helpers ── */
  const attributeGroups: Record<string, Set<string>> = {};
  (product.variants || []).forEach((v: any) => {
    Object.entries(v.attributes || {}).forEach(([k, val]) => {
      if (!attributeGroups[k]) attributeGroups[k] = new Set();
      attributeGroups[k].add(val as string);
    });
  });

  /* Auto-select single variation */
  useEffect(() => {
    const autoSelect: Record<string, string> = {};
    let changed = false;
    Object.entries(attributeGroups).forEach(([k, valueSet]) => {
      if (valueSet.size === 1) {
        const val = Array.from(valueSet)[0];
        if (selectedAttributes[k] !== val) {
          autoSelect[k] = val;
          changed = true;
        }
      }
    });
    if (changed) {
      setSelectedAttributes(prev => ({ ...prev, ...autoSelect }));
    }
  }, [product.variants]);

  const selectAttr = (key: string, val: string) => {
    setSelectedAttributes((prev) => ({ ...prev, [key]: val }));
  };

  const matchedVariant = product.variants?.find((v: any) =>
    Object.entries(selectedAttributes).every(([k, val]) => v.attributes[k] === val)
  ) || null;

  useEffect(() => {
    if (Object.keys(selectedAttributes).length > 0 && matchedVariant && matchedVariant.image_id) {
      const idx = product.images?.findIndex((img: any) => img.id === matchedVariant.image_id);
      if (idx !== undefined && idx !== -1) {
        setActiveImageIdx(idx);
        const el = document.getElementById("gallery-scroll-container");
        if (el) {
          el.scrollTo({ left: el.clientWidth * idx, behavior: "smooth" });
        }
      }
    }
  }, [selectedAttributes, matchedVariant, product.images]);

  const allSelected =
    Object.keys(attributeGroups).length === 0 ||
    Object.keys(attributeGroups).every((k) => selectedAttributes[k]);

  /* ── images ── */
  const images: any[] = product.images || [];
  const mainImage =
    images.find((i) => i.is_main) || images[0];

  /* ── add to cart ── */
  const handleAddToCart = () => {
    if (product.is_sold_out) {
      toast.error("This product is currently sold out and cannot be ordered.");
      return;
    }

    if (bundleData.isBundle) {
      if (!bundleData.isComplete) {
        if (bundleData.isSlot0SizeMissing) {
          toast.error(`Please select options for ${product.name} first.`);
          const el = document.getElementById("product-variations-section") || document.querySelector(".product-selectors-container");
          if (el) {
            el.scrollIntoView({ behavior: "smooth", block: "center" });
            el.classList.add("variation-highlight-flash");
            setTimeout(() => el.classList.remove("variation-highlight-flash"), 1500);
          }
        } else {
          toast.error(`Please select all products to complete your ${bundleData.tier.name} bundle.`);
        }
        return;
      }
      // Add all bundle items to cart with their discounted unit prices
      bundleData.items.forEach((item: any, idx: number) => {
        const itemSku = item.variant?.sku || item.product?.sku || `PROD-${item.product.id}-${idx}`;
        const itemImg = item.image || item.product.images?.[0]?.url || "";
        const itemAttrs = {
          ...(item.variant?.attributes || {}),
          "Bundle": `${bundleData.tier.name} (${bundleData.tier.discount_percentage}% OFF)`
        };
        addToCart({
          sku: itemSku,
          product_sku: item.product?.sku || `PROD-${item.product.id}`,
          name: item.product.name,
          price: item.discountedPrice,
          quantity: 1,
          image: itemImg,
          attributes: itemAttrs,
        });
      });

      if (bundleData.freeDelivery) {
        if (typeof window !== "undefined") {
          localStorage.setItem("poshplex_bundle_free_shipping", "true");
        }
      }
      toast.success(`${bundleData.tier.name} bundle added to cart!`);
      return;
    }

    const hasAttributes = Object.keys(attributeGroups).length > 0;
    if (hasAttributes && (!allSelected || !matchedVariant)) return;

    const img = matchedVariant
      ? (images.find((i: any) => i.id === matchedVariant.image_id)?.url || mainImage?.url || "")
      : (mainImage?.url || "");
      
    const finalSku = matchedVariant ? matchedVariant.sku : product.sku;
    const finalPrice = matchedVariant 
      ? parseFloat(matchedVariant.selling_price || matchedVariant.price)
      : parseFloat(product.selling_price || product.price || product.base_price || 0);
    const finalAttributes = matchedVariant ? matchedVariant.attributes : {};

    addToCart({
      sku: finalSku || `PROD-${product.id}`,
      product_sku: product.sku || `PROD-${product.id}`,
      name: product.name,
      price: finalPrice,
      quantity,
      image: img,
      attributes: finalAttributes,
    });
  };

  /* ── price to display ── */
  const displayPrice = matchedVariant
    ? formatBDT(matchedVariant.selling_price || matchedVariant.price)
    : (() => {
      const vs = (product.variants || []).filter((v: any) => v.is_active !== false);
      if (!vs.length) return formatBDT(product.base_price || 0);
      const prices = vs.map((v: any) => parseFloat(v.selling_price || v.price || 0));
      const lo = Math.round(Math.min(...prices));
      const hi = Math.round(Math.max(...prices));
      return lo === hi ? formatBDT(lo) : `${formatBDT(lo)} – ${formatBDT(hi)}`;
    })();

  /* ── gallery scroll tracker ── */
  const handleGalleryScroll = (e: React.UIEvent<HTMLDivElement>) => {
    const target = e.currentTarget;
    const scrollLeft = target.scrollLeft;
    const clientWidth = target.clientWidth;
    if (clientWidth > 0) {
      const idx = Math.round(scrollLeft / clientWidth);
      if (idx !== activeImageIdx) {
        setActiveImageIdx(idx);
      }
    }
  };

  /* ── Product videos parser (supports multiple YouTube watch/shorts/youtu.be/embed/live & direct video URLs) ── */
  const productVideos = React.useMemo(() => {
    const rawList: string[] = Array.isArray(product.video_urls) && product.video_urls.length > 0
      ? product.video_urls.map((v: any) => String(v || "").trim()).filter(Boolean)
      : (product.youtube_video_url && String(product.youtube_video_url).trim()
          ? [String(product.youtube_video_url).trim()]
          : []);

    const seen = new Set<string>();
    const parsed: Array<{
      key: string;
      type: "youtube" | "direct";
      src: string;
      popupSrc: string;
      thumbnailUrl: string;
      watchUrl: string;
      isShort: boolean;
    }> = [];

    for (const raw of rawList) {
      if (seen.has(raw)) continue;
      seen.add(raw);
      try {
        const normalized = raw.startsWith("http") ? raw : `https://${raw}`;
        const u = new URL(normalized);
        const host = u.hostname.toLowerCase();
        const pathLower = u.pathname.toLowerCase();

        if (host.includes("youtube.com") || host.includes("youtu.be")) {
          let videoId = "";
          let isShort = false;
          if (host.includes("youtu.be")) {
            videoId = u.pathname.replace(/^\/+/, "").split("/")[0];
          } else if (u.pathname.startsWith("/shorts/")) {
            videoId = u.pathname.split("/shorts/")[1]?.split("/")[0] || "";
            isShort = true;
          } else if (u.pathname.startsWith("/embed/")) {
            videoId = u.pathname.split("/embed/")[1]?.split("/")[0] || "";
          } else if (u.pathname.startsWith("/live/")) {
            videoId = u.pathname.split("/live/")[1]?.split("/")[0] || "";
          } else {
            videoId = u.searchParams.get("v") || "";
          }
          if (!videoId) continue;

          const params = new URLSearchParams({ rel: "0", enablejsapi: "1" });
          // Only autoplay the first video so multiple embeds never play simultaneously on load
          if (product.video_autoplay && parsed.length === 0) {
            params.set("autoplay", "1");
            if (product.video_mute !== false) params.set("mute", "1");
          } else if (product.video_mute) {
            params.set("mute", "1");
          }

          const popupParams = new URLSearchParams({ rel: "0", autoplay: "1", enablejsapi: "1" });
          if (product.video_mute) {
            popupParams.set("mute", "1");
          }

          parsed.push({
            key: `yt-${videoId}-${parsed.length}`,
            type: "youtube",
            src: `https://www.youtube.com/embed/${videoId}?${params.toString()}`,
            popupSrc: `https://www.youtube.com/embed/${videoId}?${popupParams.toString()}`,
            thumbnailUrl: `https://img.youtube.com/vi/${videoId}/hqdefault.jpg`,
            watchUrl: normalized,
            isShort,
          });
        } else if (/\.(mp4|webm|mov|m4v|ogg)$/.test(pathLower)) {
          parsed.push({
            key: `vid-${parsed.length}`,
            type: "direct",
            src: normalized,
            popupSrc: normalized,
            thumbnailUrl: "",
            watchUrl: normalized,
            isShort: false,
          });
        }
      } catch {
        // Ignore malformed URLs safely
      }
    }
    return parsed;
  }, [product.video_urls, product.youtube_video_url, product.video_autoplay, product.video_mute]);
  const allVideosAreShorts = productVideos.length > 0 && productVideos.every(v => v.isShort);

  /* ── Video popup lightbox state (dark blurred backdrop + close button, guarantees single video playing) ── */
  const [activePopupVideo, setActivePopupVideo] = useState<(typeof productVideos)[number] | null>(null);

  const closePopupVideo = useCallback(() => {
    setActivePopupVideo(null);
    // Resume storefront background music if it was playing before the video opened
    resumeAfterVideo();
  }, [resumeAfterVideo]);

  useEffect(() => {
    if (!activePopupVideo) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") closePopupVideo();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [activePopupVideo, closePopupVideo]);

  // Safety cleanup: resume music if user navigates away while video popup is still open
  useEffect(() => {
    return () => {
      resumeAfterVideo();
    };
  }, [resumeAfterVideo]);

  /* ── Single-active-video playback coordinator (YouTube iframes + HTML5 videos) ── */
  const ytIframeRefs = React.useRef<Record<string, HTMLIFrameElement | null>>({});
  const htmlVideoRefs = React.useRef<Record<string, HTMLVideoElement | null>>({});

  const pauseOtherVideos = useCallback((activeKey: string) => {
    Object.entries(ytIframeRefs.current).forEach(([key, iframe]) => {
      if (key !== activeKey && iframe?.contentWindow) {
        iframe.contentWindow.postMessage(
          JSON.stringify({ event: "command", func: "pauseVideo", args: [] }),
          "*"
        );
      }
    });
    Object.entries(htmlVideoRefs.current).forEach(([key, videoEl]) => {
      if (key !== activeKey && videoEl && !videoEl.paused) {
        videoEl.pause();
      }
    });
  }, []);

  useEffect(() => {
    if (productVideos.length < 2) return;

    const handleYouTubeMessage = (event: MessageEvent) => {
      if (
        typeof event.origin !== "string" ||
        (!event.origin.includes("youtube.com") && !event.origin.includes("youtube-nocookie.com"))
      ) {
        return;
      }

      let payload: any = event.data;
      if (typeof payload === "string") {
        try {
          payload = JSON.parse(payload);
        } catch {
          return;
        }
      }
      if (!payload || typeof payload !== "object") return;

      // YouTube sends playerState=1 (PLAYING) via infoDelivery or onStateChange
      const state =
        payload.event === "onStateChange"
          ? payload.info
          : payload.event === "infoDelivery"
          ? payload.info?.playerState
          : undefined;

      if (state !== 1) return;

      // Identify which iframe triggered playback via event.source or fallback payload.id
      const matchedEntry = Object.entries(ytIframeRefs.current).find(
        ([key, iframe]) => (iframe?.contentWindow && iframe.contentWindow === event.source) || (payload.id && key === payload.id)
      );
      if (matchedEntry) {
        pauseOtherVideos(matchedEntry[0]);
      }
    };

    window.addEventListener("message", handleYouTubeMessage);
    return () => window.removeEventListener("message", handleYouTubeMessage);
  }, [productVideos.length, pauseOtherVideos]);
  const missingKeys = Object.keys(attributeGroups).filter(k => !selectedAttributes[k]);
  const placeholderText = missingKeys.length > 0
    ? `CHOOSE ${missingKeys.map(k => k.toLowerCase()).join(" & ")}`
    : "SELECT OPTIONS";

  const handlePlaceholderClick = () => {
    const el = document.getElementById("product-variations-section") || document.querySelector(".product-selectors-container");
    if (el) {
      el.scrollIntoView({ behavior: "smooth", block: "center" });
      el.classList.add("variation-highlight-flash");
      setTimeout(() => el.classList.remove("variation-highlight-flash"), 1500);
    } else {
      window.scrollTo({ top: 0, behavior: "smooth" });
    }
  };

  return (
    <div className="product-page-wrapper" style={{ background: "#fff", minHeight: "100vh" }}>

      {/* ── TOP: Two-column layout ── */}
      <div
        className="product-two-col"
        style={{
          display: "grid",
          gap: 0,
          maxWidth: 1400,
          margin: "0 auto",
          alignItems: "start",
          padding: "0 0",
        }}
      >

        {/* LEFT: Image Gallery + Product Videos below image */}
        <div className="product-gallery-container" style={{ width: "100%", background: "#fff" }}>
          <div style={{ position: "relative", width: "100%", background: "#f0f0f3", overflow: "hidden" }}>
          <div
            className="product-gallery-inner hide-scrollbar"
            style={{ display: "flex", overflowX: "auto", scrollSnapType: "x mandatory", width: "100%", cursor: "zoom-in", scrollBehavior: "smooth" }}
            onScroll={handleGalleryScroll}
            id="gallery-scroll-container"
          >
            {images.length > 0 ? (
              images.map((img: any, idx: number) => (
                <div key={idx} suppressHydrationWarning style={{ flex: "0 0 100%", scrollSnapAlign: "start", position: "relative", width: "100%", aspectRatio: "1/1" }}>
                  <Image unoptimized={true}
                    src={img.url || "https://placehold.co/600x600/f0f0f0/999.png?text=No+Image"}
                    alt={`${product.name} view ${idx + 1}`}
                    className="product-hero-img object-contain"
                    fill
                    sizes="(max-width: 768px) 100vw, (max-width: 1200px) 50vw, 33vw"
                    style={{ objectFit: 'contain' }}
                    onClick={() => setLightboxUrl(img.url)}
                  />
                </div>
              ))
            ) : (
              <div suppressHydrationWarning style={{ flex: "0 0 100%", scrollSnapAlign: "start", position: "relative", width: "100%", aspectRatio: "1/1" }}>
                <Image unoptimized={true}
                  src={`https://placehold.co/600x600/f0f0f0/999.png?text=${encodeURIComponent(product.name)}`}
                  alt={product.name}
                  className="product-hero-img object-contain"
                  fill
                  sizes="(max-width: 768px) 100vw, (max-width: 1200px) 50vw, 33vw"
                  style={{ objectFit: 'contain' }}
                />
              </div>
            )}
          </div>

          {/* Slider Controls */}
          {images.length > 1 && (
            <>
              <button
                type="button"
                aria-label="Previous image"
                onClick={(e) => {
                  e.stopPropagation();
                  const el = document.getElementById("gallery-scroll-container");
                  if (el) {
                    if (activeImageIdx === 0) {
                      el.scrollTo({ left: el.clientWidth * (images.length - 1), behavior: "smooth" });
                    } else {
                      el.scrollBy({ left: -el.clientWidth, behavior: "smooth" });
                    }
                  }
                }}
                style={{
                  position: "absolute", left: 16, top: "50%", transform: "translateY(-50%)",
                  background: "rgba(255,255,255,0.8)", border: "none", width: 40, height: 40,
                  borderRadius: "50%", display: "flex", alignItems: "center", justifyContent: "center",
                  cursor: "pointer", zIndex: 10, boxShadow: "0 4px 12px rgba(0,0,0,0.1)",
                  transition: "background 0.2s"
                }}
                onMouseEnter={e => (e.currentTarget.style.background = "#fff")}
                onMouseLeave={e => (e.currentTarget.style.background = "rgba(255,255,255,0.8)")}
              >
                <ChevronLeft size={24} color="#111" />
              </button>

              <button
                type="button"
                aria-label="Next image"
                onClick={(e) => {
                  e.stopPropagation();
                  const el = document.getElementById("gallery-scroll-container");
                  if (el) {
                    if (activeImageIdx === images.length - 1) {
                      el.scrollTo({ left: 0, behavior: "smooth" });
                    } else {
                      el.scrollBy({ left: el.clientWidth, behavior: "smooth" });
                    }
                  }
                }}
                style={{
                  position: "absolute", right: 16, top: "50%", transform: "translateY(-50%)",
                  background: "rgba(255,255,255,0.8)", border: "none", width: 40, height: 40,
                  borderRadius: "50%", display: "flex", alignItems: "center", justifyContent: "center",
                  cursor: "pointer", zIndex: 10, boxShadow: "0 4px 12px rgba(0,0,0,0.1)",
                  transition: "background 0.2s"
                }}
                onMouseEnter={e => (e.currentTarget.style.background = "#fff")}
                onMouseLeave={e => (e.currentTarget.style.background = "rgba(255,255,255,0.8)")}
              >
                <ChevronRight size={24} color="#111" />
              </button>

              <div style={{
                position: "absolute", bottom: 20, left: "50%", transform: "translateX(-50%)",
                display: "flex", gap: 4, zIndex: 10, alignItems: "center"
              }}>
                {images.map((_, idx) => (
                  <button
                    key={idx}
                    type="button"
                    aria-label={`Go to slide ${idx + 1}`}
                    onClick={() => {
                      const el = document.getElementById("gallery-scroll-container");
                      if (el) el.scrollTo({ left: el.clientWidth * idx, behavior: "smooth" });
                    }}
                    style={{
                      display: "inline-flex",
                      alignItems: "center",
                      justifyContent: "center",
                      minWidth: 32,
                      minHeight: 32,
                      padding: "10px 2px",
                      background: "transparent",
                      border: "none",
                      cursor: "pointer",
                    }}
                  >
                    <span
                      style={{
                        display: "block",
                        width: activeImageIdx === idx ? 24 : 8,
                        height: 8,
                        borderRadius: 4,
                        background: activeImageIdx === idx ? "#111" : "rgba(0,0,0,0.3)",
                        transition: "all 0.3s ease"
                      }}
                    />
                  </button>
                ))}
              </div>
            </>
          )}
          </div>

          {/* ── Product Videos (directly below product image, 3 columns per row) ── */}
          {productVideos.length > 0 && (
            <div className="product-videos-wrapper">
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 10 }}>
                <span style={{ fontSize: 12, fontWeight: 800, textTransform: "uppercase", letterSpacing: "0.8px", color: "#111" }}>
                  {productVideos.length === 1 ? "Product Video" : "Product Videos"}
                </span>
              </div>
              <div className="product-videos-grid">
                {productVideos.map((vid, idx) => (
                  <button
                    key={vid.key}
                    type="button"
                    aria-label={`Play ${product.name} video ${idx + 1}`}
                    onClick={() => {
                      pauseOtherVideos(vid.key);
                      // Pause background music if currently running while video plays
                      pauseForVideo();
                      setActivePopupVideo(vid);
                    }}
                    style={{
                      display: "flex",
                      flexDirection: "column",
                      background: "#fff",
                      border: "1px solid #eee",
                      borderRadius: 6,
                      overflow: "hidden",
                      padding: 0,
                      cursor: "pointer",
                      textAlign: "left",
                      width: "100%",
                    }}
                  >
                    <div
                      style={{
                        position: "relative",
                        width: "100%",
                        aspectRatio: allVideosAreShorts ? "9 / 16" : "16 / 9",
                        background: "#111",
                        overflow: "hidden",
                      }}
                    >
                      {vid.type === "youtube" ? (
                        <img
                          src={vid.thumbnailUrl}
                          alt={`${product.name} video ${idx + 1}`}
                          loading="lazy"
                          style={{ width: "100%", height: "100%", objectFit: "cover", display: "block" }}
                        />
                      ) : (
                        <video
                          src={vid.src}
                          muted
                          playsInline
                          preload="metadata"
                          style={{ width: "100%", height: "100%", objectFit: "cover", display: "block", pointerEvents: "none" }}
                        />
                      )}
                      <div
                        style={{
                          position: "absolute",
                          inset: 0,
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "center",
                          background: "rgba(0, 0, 0, 0.28)",
                          transition: "background 0.2s ease",
                        }}
                      >
                        <div
                          style={{
                            width: 40,
                            height: 40,
                            borderRadius: "50%",
                            background: "rgba(255, 255, 255, 0.92)",
                            display: "flex",
                            alignItems: "center",
                            justifyContent: "center",
                            boxShadow: "0 4px 16px rgba(0,0,0,0.35)",
                          }}
                        >
                          <Play size={18} fill="#111" color="#111" style={{ marginLeft: 2 }} />
                        </div>
                      </div>
                    </div>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* RIGHT: Sticky info panel */}
        <div
          className="product-sticky-right"
          style={{
            position: "sticky",
            top: 0,
            padding: "40px 48px 40px 40px",
            maxHeight: "100vh",
            overflowY: "auto",
          }}
        >

          {/* Category breadcrumb removed as requested */}

          {/* Product name + heart on same row */}
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: 6 }}>
            <h1 className="product-title" style={{ color: "#111", margin: 0, textTransform: "uppercase" }}>
              {product.name}
            </h1>
            <div style={{ display: "flex", alignItems: "center", gap: 12, flexShrink: 0, marginLeft: 16, paddingTop: 2 }}>
              <span className="product-price-display" style={{ color: "#111" }}>{displayPrice}</span>
              <button
                type="button"
                onClick={handleWishlistToggle}
                aria-label={wishlisted ? "Remove from wishlist" : "Add to wishlist"}
                style={{ background: "none", border: "none", cursor: "pointer", padding: 6, color: wishlisted ? "#e11d48" : "#111", display: "flex", alignItems: "center", justifyContent: "center" }}
              >
                <Heart size={20} fill={wishlisted ? "#e11d48" : "none"} />
              </button>
            </div>
          </div>

          {/* Sold out note in red text */}
          {product.is_sold_out && (
            <div style={{
              display: "inline-flex",
              alignItems: "center",
              gap: 7,
              color: "#dc2626",
              fontWeight: 800,
              fontSize: 12,
              letterSpacing: "1px",
              textTransform: "uppercase",
              background: "#fef2f2",
              border: "1px solid #fee2e2",
              padding: "5px 12px",
              borderRadius: 3,
              marginBottom: 10
            }}>
              <span style={{ width: 7, height: 7, borderRadius: "50%", background: "#dc2626", display: "inline-block" }}></span>
              SOLD OUT
            </div>
          )}

          {/* GSM / Composition specs */}
          {product.gsm && (
            <p style={{ fontSize: 13, color: "#888", marginBottom: 12, fontWeight: 400 }}>
              {product.gsm} GSM {product.composition ? `| ${product.composition}` : ""}
            </p>
          )}

          {/* Short description moved below */}

          <div className="product-divider" style={{ borderTop: "1px solid #eee", paddingTop: 20, marginBottom: 20 }} />

          {/* ── Dynamic Attribute selectors grouped in boxes ── */}
          {Object.keys(attributeGroups).length > 0 && (
            <div id="product-variations-section" className="product-selectors-container" style={{ display: "flex", flexDirection: "column", gap: 16 }}>
              {(() => {
                const sorted = Object.entries(attributeGroups).sort(([a], [b]) => {
                  const wA = getAttributeWeight(a, initialAttributes);
                  const wB = getAttributeWeight(b, initialAttributes);
                  if (wA !== wB) return wA - wB;
                  return a.localeCompare(b);
                });

                const chunks = [];
                for (let i = 0; i < sorted.length; i += 2) {
                  chunks.push(sorted.slice(i, i + 2));
                }

                return chunks.map((chunk, chunkIdx) => (
                  <div key={chunkIdx} style={{ border: "1px solid #e2e8f0", borderRadius: 8, padding: "16px 16px 6px 16px", background: "#f8fafc" }}>
                    <div className="product-selectors-grid">
                      {chunk.map(([key, valueSet]) => {
                        const attrDef = initialAttributes.find((a: any) => a.code === key);
                        const displayStyle = attrDef?.display_style || "text";
                        const choiceMetadata = attrDef?.choice_metadata || {};
                        const displayLabel = attrDef ? attrDef.name : (key.charAt(0).toUpperCase() + key.slice(1));
                        
                        return (
                          <div key={key} className="selector-group" style={{ marginBottom: 12 }}>
                            <p className="selector-label" style={{ color: "#334155", fontWeight: 700, fontSize: 11.5 }}>
                              {displayLabel}
                            </p>
                            <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }} className="selectors-flex">
                              {Array.from(valueSet).sort((a, b) => {
                                if (!attrDef || !attrDef.choices) return 0;
                                const idxA = attrDef.choices.indexOf(a);
                                const idxB = attrDef.choices.indexOf(b);
                                if (idxA !== -1 && idxB !== -1) return idxA - idxB;
                                if (idxA !== -1) return -1;
                                if (idxB !== -1) return 1;
                                return String(a).localeCompare(String(b));
                              }).map((val) => {
                                const isSelected = selectedAttributes[key] === val;
                                
                                if (displayStyle === "color") {
                                  const hexColor = choiceMetadata[val] || toHex(val);
                                  return (
                                    <button
                                      key={val}
                                      type="button"
                                      title={val}
                                      aria-label={`Select ${displayLabel || key} ${val}`}
                                      onClick={() => selectAttr(key, val)}
                                      style={{
                                        width: 24, height: 24, borderRadius: "50%",
                                        background: hexColor,
                                        border: "1px solid rgba(0,0,0,0.15)",
                                        outline: isSelected ? "2px solid #334155" : "none",
                                        outlineOffset: 2,
                                        cursor: "pointer",
                                        transition: "all 0.15s",
                                      }}
                                    />
                                  );
                                }
                                
                                if (displayStyle === "image") {
                                  const imgUrl = choiceMetadata[val];
                                  return (
                                    <button
                                      key={val}
                                      type="button"
                                      title={val}
                                      aria-label={`Select ${displayLabel || key} ${val}`}
                                      onClick={() => selectAttr(key, val)}
                                      style={{
                                        width: 40, height: 40, borderRadius: 4,
                                        backgroundImage: imgUrl ? `url(${imgUrl})` : 'none',
                                        backgroundColor: imgUrl ? 'transparent' : '#eee',
                                        backgroundSize: 'cover',
                                        backgroundPosition: 'center',
                                        border: isSelected ? "2px solid #334155" : "1px solid #cbd5e1",
                                        cursor: "pointer",
                                        transition: "border 0.15s",
                                      }}
                                    />
                                  );
                                }

                                return (
                                  <button
                                    key={val}
                                    type="button"
                                    aria-label={`Select ${displayLabel || key} ${val}`}
                                    onClick={() => selectAttr(key, val)}
                                    style={{
                                      padding: "5px 12px",
                                      border: isSelected ? "1.5px solid #334155" : "1px solid #cbd5e1",
                                      background: isSelected ? "#334155" : "#ffffff",
                                      color: isSelected ? "#ffffff" : "#475569",
                                      fontSize: 12, fontWeight: isSelected ? 700 : 500,
                                      cursor: "pointer", borderRadius: 4,
                                      transition: "all 0.15s",
                                      minWidth: 32,
                                      boxShadow: isSelected ? "0 1px 3px rgba(51,65,85,0.15)" : "none"
                                    }}
                                  >
                                    {val}
                                  </button>
                                );
                              })}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                ));
              })()}
            </div>
          )}

          {/* ── Unified QTY & Size Chart Row (QTY Left-aligned, Size Chart Right-aligned) ── */}
          <div
            className="product-qty-and-size-row"
            style={{
              marginTop: 14,
              marginBottom: 16,
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              gap: 12,
              width: "100%",
            }}
          >
            {/* Left: QTY Stepper */}
            {!bundleData.isBundle ? (
              <div
                className="product-qty-container"
                style={{
                  display: "flex",
                  flexDirection: "row",
                  alignItems: "center",
                  justifyContent: "flex-start",
                  gap: 12,
                  margin: 0,
                }}
              >
                <span
                  style={{
                    fontSize: 11,
                    fontWeight: 700,
                    color: "#475569",
                    textTransform: "uppercase",
                    letterSpacing: "0.5px",
                  }}
                >
                  QTY
                </span>
                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    border: "1px solid #cbd5e1",
                    borderRadius: 4,
                    width: "fit-content",
                    background: "#fff",
                    overflow: "hidden",
                  }}
                >
                  <button
                    type="button"
                    aria-label="Decrease quantity"
                    onClick={() => setQuantity(q => Math.max(1, q - 1))}
                    style={{
                      width: 34,
                      height: 34,
                      minWidth: 34,
                      minHeight: 34,
                      background: "#f8fafc",
                      border: "none",
                      borderRight: "1px solid #cbd5e1",
                      cursor: "pointer",
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                      color: "#334155",
                    }}
                    onMouseEnter={e => (e.currentTarget.style.background = "#f1f5f9")}
                    onMouseLeave={e => (e.currentTarget.style.background = "#f8fafc")}
                  >
                    <Minus size={12} />
                  </button>
                  <span
                    style={{
                      width: 36,
                      textAlign: "center",
                      fontSize: 13,
                      fontWeight: 700,
                      color: "#0f172a",
                    }}
                  >
                    {quantity}
                  </span>
                  <button
                    type="button"
                    aria-label="Increase quantity"
                    onClick={() => setQuantity(q => q + 1)}
                    style={{
                      width: 34,
                      height: 34,
                      minWidth: 34,
                      minHeight: 34,
                      background: "#f8fafc",
                      border: "none",
                      borderLeft: "1px solid #cbd5e1",
                      cursor: "pointer",
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                      color: "#334155",
                    }}
                    onMouseEnter={e => (e.currentTarget.style.background = "#f1f5f9")}
                    onMouseLeave={e => (e.currentTarget.style.background = "#f8fafc")}
                  >
                    <Plus size={12} />
                  </button>
                </div>
              </div>
            ) : (
              <div />
            )}

            {/* Right: Size Chart & AI Virtual Fit Check Buttons */}
            <div
              className="product-size-chart-row"
              style={{
                display: "flex",
                alignItems: "center",
                gap: 8,
                justifyContent: "flex-end",
                margin: 0,
              }}
            >
              <button
                type="button"
                id="size-chart-trigger-btn"
                onClick={() => setShowSizeChartModal(true)}
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 7,
                  backgroundColor: "#ffffff",
                  border: "1px solid #cbd5e1",
                  borderRadius: "6px",
                  padding: "7px 14px",
                  fontSize: "12px",
                  fontWeight: 700,
                  color: "#334155",
                  cursor: "pointer",
                  textTransform: "uppercase",
                  letterSpacing: "0.5px",
                  transition: "all 0.15s ease",
                  boxShadow: "0 1px 2px rgba(0, 0, 0, 0.03)",
                  whiteSpace: "nowrap",
                }}
                onMouseEnter={(e) => {
                  e.currentTarget.style.backgroundColor = "#f8fafc";
                  e.currentTarget.style.borderColor = "#94a3b8";
                  e.currentTarget.style.color = "#0f172a";
                }}
                onMouseLeave={(e) => {
                  e.currentTarget.style.backgroundColor = "#ffffff";
                  e.currentTarget.style.borderColor = "#cbd5e1";
                  e.currentTarget.style.color = "#334155";
                }}
              >
                <Ruler size={14} strokeWidth={2.2} />
                <span>Size Chart</span>
              </button>

              {isFitCheckActive && (
                <button
                  type="button"
                  id="ai-virtual-fit-trigger-btn"
                  onClick={() => setShowVirtualFitModal(true)}
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    gap: 7,
                    backgroundColor: "#09090b",
                    border: "1px solid #8b5cf6",
                    borderRadius: "6px",
                    padding: "7px 14px",
                    fontSize: "12px",
                    fontWeight: 700,
                    color: "#c084fc",
                    cursor: "pointer",
                    textTransform: "uppercase",
                    letterSpacing: "0.5px",
                    transition: "all 0.15s ease",
                    boxShadow: "0 2px 8px rgba(139, 92, 246, 0.2)",
                    whiteSpace: "nowrap",
                  }}
                  onMouseEnter={(e) => {
                    e.currentTarget.style.backgroundColor = "#18181b";
                    e.currentTarget.style.borderColor = "#a855f7";
                    e.currentTarget.style.color = "#ffffff";
                  }}
                  onMouseLeave={(e) => {
                    e.currentTarget.style.backgroundColor = "#09090b";
                    e.currentTarget.style.borderColor = "#8b5cf6";
                    e.currentTarget.style.color = "#c084fc";
                  }}
                >
                  <Sparkles size={14} color="#a855f7" />
                  <span>AI FIT CHECK</span>
                </button>
              )}
            </div>
          </div>

          {/* Buy More & Save Combo Offer Bundle Selector */}
          <BuyMoreAndSave
            currentProduct={product}
            currentVariant={matchedVariant}
            selectedAttributes={selectedAttributes}
            onSelectAttribute={(key, val) => selectAttr(key, val)}
            initialAttributes={initialAttributes}
            onBundleChange={(bInfo) => setBundleData(bInfo)}
            onAddToCart={handleAddToCart}
            onBuyNow={() => {
              handleAddToCart();
              router.push("/checkout");
            }}
          />

          {/* Bundle Savings Note above action buttons (Mobile only or outer fallback) */}
          {bundleData.isBundle && bundleData.isComplete && bundleData.savings > 0 && (
            <div className="bundle-savings-outer-banner" style={{
              marginBottom: 10,
              padding: "9px 13px",
              backgroundColor: "#f0fdf4",
              border: "1.5px solid #86efac",
              borderRadius: 6,
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              gap: 8,
              boxShadow: "0 1px 3px rgba(22, 163, 74, 0.08)"
            }}>
              <div style={{ display: "flex", alignItems: "center", gap: 7 }}>
                <span style={{ fontSize: 16 }}>🎉</span>
                <span style={{ fontSize: 12, fontWeight: 700, color: "#15803d" }}>
                  {bundleData.tier.name} Bundle Unlocked! You are saving Tk {Math.round(bundleData.savings)}
                </span>
              </div>
              <span style={{
                backgroundColor: "#16a34a",
                color: "#ffffff",
                fontSize: 10.5,
                fontWeight: 800,
                padding: "2.5px 7px",
                borderRadius: 4
              }}>
                SAVE Tk {Math.round(bundleData.savings)}
              </span>
            </div>
          )}

          {/* State-dependent Action buttons */}
          <div className={`product-action-buttons-wrapper ${bundleData.isBundle ? "is-bundle-active" : ""}`}>
            {product.is_sold_out ? (
              <button
                disabled
                style={{
                  width: "100%",
                  height: 48,
                  fontSize: 13,
                  fontWeight: 800,
                  textTransform: "uppercase",
                  letterSpacing: "1px",
                  background: "#fef2f2",
                  color: "#dc2626",
                  border: "2px solid #ef4444",
                  cursor: "not-allowed",
                  borderRadius: 0,
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  gap: 8,
                }}
              >
                SOLD OUT
              </button>
            ) : bundleData.isBundle ? (
              bundleData.isComplete ? (
                <>
                  <button
                    onClick={handleAddToCart}
                    style={{
                      flex: 1, height: 48, fontSize: 13, fontWeight: 700,
                      textTransform: "uppercase", letterSpacing: "1px",
                      background: "#1e293b", color: "#fff", border: "none",
                      cursor: "pointer", transition: "background 0.2s", borderRadius: 6,
                    }}
                    onMouseEnter={e => (e.target as HTMLButtonElement).style.background = "#334155"}
                    onMouseLeave={e => (e.target as HTMLButtonElement).style.background = "#1e293b"}
                  >
                    Add Bundle to Cart (Tk {Math.round(bundleData.totalPrice)})
                  </button>
                  <button
                    onClick={() => {
                      handleAddToCart();
                      router.push("/checkout");
                    }}
                    style={{
                      flex: 1, height: 48, fontSize: 13, fontWeight: 700,
                      textTransform: "uppercase", letterSpacing: "1px",
                      background: "#fff", color: "#1e293b", border: "1.5px solid #334155",
                      cursor: "pointer", transition: "all 0.2s", borderRadius: 6,
                    }}
                    onMouseEnter={e => {
                      (e.target as HTMLButtonElement).style.background = "#1e293b";
                      (e.target as HTMLButtonElement).style.color = "#fff";
                    }}
                    onMouseLeave={e => {
                      (e.target as HTMLButtonElement).style.background = "#fff";
                      (e.target as HTMLButtonElement).style.color = "#1e293b";
                    }}
                  >
                    Buy Bundle Now
                  </button>
                </>
              ) : (
                <button
                  onClick={() => {
                    if (bundleData.isSlot0SizeMissing) {
                      toast.error(`Please select options for ${product.name} first.`);
                      const el = document.getElementById("product-variations-section") || document.querySelector(".product-selectors-container");
                      if (el) {
                        el.scrollIntoView({ behavior: "smooth", block: "center" });
                        el.classList.add("variation-highlight-flash");
                        setTimeout(() => el.classList.remove("variation-highlight-flash"), 1500);
                      }
                    } else {
                      toast.error("Please click '+ Choose product' to fill all bundle slots.");
                    }
                  }}
                  style={{
                    width: "100%", height: 48, fontSize: 12, fontWeight: 700,
                    textTransform: "uppercase", letterSpacing: "0.8px",
                    background: "#f8fafc", color: "#475569", border: "1.5px dashed #cbd5e1",
                    cursor: "pointer", borderRadius: 6,
                  }}
                >
                  {bundleData.isSlot0SizeMissing
                    ? `SELECT OPTIONS FOR ${product.name.toUpperCase()} TO UNLOCK BUNDLE`
                    : "SELECT ALL PRODUCTS TO UNLOCK BUNDLE DISCOUNT"}
                </button>
              )
            ) : allSelected ? (
              <>
                <button
                  onClick={handleAddToCart}
                  style={{
                    flex: 1, height: 48, fontSize: 13, fontWeight: 700,
                    textTransform: "uppercase", letterSpacing: "1px",
                    background: "#111", color: "#fff", border: "none",
                    cursor: "pointer", transition: "background 0.2s", borderRadius: 0,
                  }}
                  onMouseEnter={e => (e.target as HTMLButtonElement).style.background = "#333"}
                  onMouseLeave={e => (e.target as HTMLButtonElement).style.background = "#111"}
                >
                  Add to Cart
                </button>
                <button
                  onClick={() => {
                    handleAddToCart();
                    router.push("/checkout");
                  }}
                  style={{
                    flex: 1, height: 48, fontSize: 13, fontWeight: 700,
                    textTransform: "uppercase", letterSpacing: "1px",
                    background: "#fff", color: "#111", border: "2px solid #111",
                    cursor: "pointer", transition: "all 0.2s", borderRadius: 0,
                  }}
                  onMouseEnter={e => {
                    (e.target as HTMLButtonElement).style.background = "#111";
                    (e.target as HTMLButtonElement).style.color = "#fff";
                  }}
                  onMouseLeave={e => {
                    (e.target as HTMLButtonElement).style.background = "#fff";
                    (e.target as HTMLButtonElement).style.color = "#111";
                  }}
                >
                  Buy Now
                </button>
              </>
            ) : (
              <>
                <button
                  type="button"
                  onClick={handlePlaceholderClick}
                  style={{
                    flex: 1, height: 48, fontSize: 11, fontWeight: 700,
                    textTransform: "uppercase", letterSpacing: "1px",
                    background: "#f0f0f3", color: "#2f2f2f", border: "1px solid #ddd",
                    cursor: "pointer", borderRadius: 0,
                  }}
                >
                  {placeholderText}
                </button>
                <button
                  type="button"
                  onClick={handlePlaceholderClick}
                  style={{
                    flex: 1, height: 48, fontSize: 11, fontWeight: 700,
                    textTransform: "uppercase", letterSpacing: "1px",
                    background: "#fff", color: "#525252", border: "2px dashed #94a3b8",
                    cursor: "pointer", borderRadius: 0,
                  }}
                >
                  Buy Now
                </button>
              </>
            )}
          </div>

          {/* Helper prompt */}
          {!product.is_sold_out && !allSelected && Object.keys(attributeGroups).length > 0 && (
            <p style={{ fontSize: 12, color: "#525252", fontWeight: 500, textAlign: "center", marginBottom: 16 }}>
              Please select {Object.keys(attributeGroups).sort((a, b) => getAttributeWeight(a, initialAttributes) - getAttributeWeight(b, initialAttributes)).join(" and ")} to view purchase actions
            </p>
          )}

          <div style={{ borderTop: "1px solid #eee", marginTop: 8 }} />

          {/* Short description */}
          {product.short_description && (
            <p style={{ fontSize: 13, color: "#475569", marginBottom: 16, lineHeight: 1.6, fontStyle: "italic" }}>
              {product.short_description}
            </p>
          )}

          {/* ── Accordions ── */}
          {([
            { key: "description" as AccordionSection, label: "Description", show: !!product.description },
            { key: "sizeGuide" as AccordionSection, label: "Size Guide", show: true },
            { key: "care" as AccordionSection, label: "Care & Cleaning", show: !!product.care_instructions },
            { key: "reviews" as AccordionSection, label: `Customer Reviews`, badge: reviewCount, show: true },
          ] as { key: AccordionSection; label: string; badge?: number; show: boolean }[]).map(({ key, label, badge, show }) => {
            if (!show) return null;
            const isAlwaysOpen = key === "reviews" || key === "sizeGuide";
            const isOpen = isAlwaysOpen ? true : openSection === key;
            return (
              <div key={key} style={{ borderBottom: "1px solid #eee" }}>
                <button
                  type="button"
                  aria-label={label}
                  aria-expanded={isOpen}
                  onClick={() => !isAlwaysOpen && toggleSection(key)}
                  className="accordion-toggle-btn"
                  style={{
                    width: "100%", display: "flex", justifyContent: "space-between",
                    alignItems: "center", minHeight: 48, padding: "14px 0", background: "none",
                    border: "none", cursor: isAlwaysOpen ? "default" : "pointer", textAlign: "left",
                  }}
                >
                  <span style={{ fontSize: 14, fontWeight: isOpen ? 600 : 400, color: "#111", display: "flex", alignItems: "center", gap: 8 }}>
                    {label}
                    {badge != null && badge > 0 && (
                      <span style={{ background: "#111", color: "#fff", borderRadius: "50%", width: 20, height: 20, fontSize: 11, display: "flex", alignItems: "center", justifyContent: "center" }}>
                        {badge}
                      </span>
                    )}
                  </span>
                  {!isAlwaysOpen && (isOpen ? <ChevronUp size={16} color="#555" /> : <ChevronDown size={16} color="#555" />)}
                </button>

                {isOpen && (
                  <div className="accordion-content-box" style={{ paddingBottom: 20 }}>

                    {/* Description */}
                    {key === "description" && (
                      <p style={{ fontSize: 13, color: "#555", lineHeight: 1.75, whiteSpace: "pre-wrap" }}>
                        {product.description}
                      </p>
                    )}

                    {/* Size Guide table */}
                    {key === "sizeGuide" && (
                      <div className="size-guide-container" style={{ width: "100%", display: "flex", flexDirection: "column", gap: 14 }}>
                        {(product.size_guide?.tables && product.size_guide.tables.length > 0) ? (
                          product.size_guide.tables.map((table: any, tIdx: number) => (
                            <div key={tIdx} style={{ width: "100%", overflowX: "auto" }}>
                              {table.name && <h4 style={{ fontSize: 12, fontWeight: 600, marginBottom: 8, textTransform: "uppercase", color: "#111" }}>{table.name}</h4>}
                              <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12 }}>
                                <thead>
                                  <tr>
                                    {table.headers.map((h: string) => (
                                      <th key={h} style={{ borderBottom: "1px solid #eee", padding: "6px 4px 6px 0", textAlign: "left", fontWeight: 600, color: "#111", fontSize: 11, textTransform: "uppercase", letterSpacing: "0.5px", whiteSpace: "nowrap" }}>
                                        {h}
                                      </th>
                                    ))}
                                  </tr>
                                </thead>
                                <tbody>
                                  {table.rows.map((row: string[], idx: number) => (
                                    <tr key={idx} style={{ borderBottom: "1px solid #f5f5f5" }}>
                                      {row.map((col: string, ci: number) => (
                                        <td key={ci} style={{ padding: "6px 4px 6px 0", color: "#444", fontSize: 12, whiteSpace: "nowrap" }}>{col}</td>
                                      ))}
                                    </tr>
                                  ))}
                                </tbody>
                              </table>
                            </div>
                          ))
                        ) : (
                          <div style={{ width: "100%", overflowX: "auto" }}>
                            <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12 }}>
                              <thead>
                                <tr>
                                  {(product.size_guide?.headers || ["Size", "Chest", "Length", "Sleeve"]).map((h: string) => (
                                    <th key={h} style={{ borderBottom: "1px solid #eee", padding: "6px 8px 6px 0", textAlign: "left", fontWeight: 700, color: "#111", fontSize: 11, textTransform: "uppercase", letterSpacing: "0.5px", whiteSpace: "nowrap" }}>
                                      {h}
                                    </th>
                                  ))}
                                </tr>
                              </thead>
                              <tbody>
                                {(product.size_guide?.rows || [
                                  ["M", "40\"", "28\"", "8.5\""],
                                  ["L", "42\"", "29\"", "9\""],
                                  ["XL", "44\"", "30\"", "9.5\""],
                                  ["XXL", "46\"", "31\"", "10\""]
                                ]).map((row: string[], idx: number) => (
                                  <tr key={idx} style={{ borderBottom: "1px solid #f5f5f5" }}>
                                    {row.map((col: string, ci: number) => (
                                      <td key={ci} style={{ padding: "7px 8px 7px 0", color: ci === 0 ? "#111" : "#555", fontWeight: ci === 0 ? 700 : 500, fontSize: 12, whiteSpace: "nowrap" }}>{col}</td>
                                    ))}
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          </div>
                        )}
                      </div>
                    )}

                    {/* Care instructions */}
                    {key === "care" && (
                      <p style={{ fontSize: 13, color: "#555", lineHeight: 1.75, whiteSpace: "pre-wrap" }}>
                        {product.care_instructions}
                      </p>
                    )}

                    {/* Reviews section */}
                    {key === "reviews" && (
                      <ProductReviews product={product} initialReviews={initialReviews} setLightboxUrl={setLightboxUrl} />
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* ── Related Products ── */}
      <div className="related-products-wrapper">
        <h2 style={{ fontSize: 13, fontWeight: 800, textTransform: "uppercase", letterSpacing: "1.5px", color: "var(--text-muted)", borderBottom: "1px solid var(--border-glass)", paddingBottom: 16, marginBottom: 32 }}>
          You might also like
        </h2>
        {isRelatedLoading ? (
          <p style={{ fontSize: 13, color: "#888", textAlign: "center", padding: "20px 0" }}>Loading related drops...</p>
        ) : relatedProducts.length > 0 ? (
          <div className="related-products-grid" style={{
            display: "grid",
            gridTemplateColumns: "repeat(6, minmax(0, 1fr))",
            gap: 24,
          }}>
            {relatedProducts.slice(0, 6).map((rp) => (
              <ProductCard key={rp.id} product={rp} />
            ))}
          </div>
        ) : (
          <p style={{ fontSize: 13, color: "#888", textAlign: "center", padding: "20px 0" }}>No related products found</p>
        )}
      </div>

      {/* ── Community Reviews ── */}
      <CommunityReviewsSection
        currentProductSlug={product.slug}
        onImageClick={(url) => setLightboxUrl(url)}
      />

      {/* ── Video Popup Lightbox (blurred dark background + close button) ── */}
      {activePopupVideo && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Product video player"
          onClick={closePopupVideo}
          style={{
            position: "fixed",
            inset: 0,
            zIndex: 9999,
            background: "rgba(0, 0, 0, 0.78)",
            backdropFilter: "blur(12px)",
            WebkitBackdropFilter: "blur(12px)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            padding: 20,
          }}
        >
          <button
            type="button"
            aria-label="Close video popup"
            onClick={(e) => {
              e.stopPropagation();
              closePopupVideo();
            }}
            style={{
              position: "absolute",
              top: 20,
              right: 20,
              width: 44,
              height: 44,
              borderRadius: "50%",
              border: "1px solid rgba(255,255,255,0.28)",
              background: "rgba(20, 20, 20, 0.85)",
              color: "#fff",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              cursor: "pointer",
              zIndex: 10000,
              boxShadow: "0 4px 16px rgba(0,0,0,0.4)",
            }}
          >
            <X size={22} />
          </button>

          <div
            onClick={(e) => e.stopPropagation()}
            style={{
              width: activePopupVideo.isShort ? "min(420px, 92vw)" : "min(960px, 94vw)",
              maxHeight: "84vh",
              aspectRatio: activePopupVideo.isShort ? "9 / 16" : "16 / 9",
              background: "#000",
              borderRadius: 12,
              overflow: "hidden",
              boxShadow: "0 20px 60px rgba(0,0,0,0.65)",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            {activePopupVideo.type === "youtube" ? (
              <iframe
                key={activePopupVideo.key}
                src={activePopupVideo.popupSrc}
                title={`${product.name} video`}
                allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                allowFullScreen
                style={{ width: "100%", height: "100%", border: 0, display: "block" }}
              />
            ) : (
              <video
                key={activePopupVideo.key}
                src={activePopupVideo.popupSrc}
                controls
                autoPlay
                playsInline
                style={{ width: "100%", height: "100%", objectFit: "contain", display: "block" }}
              />
            )}
          </div>
        </div>
      )}

      {/* ── Lightbox ── */}
      {lightboxUrl && (
        <div
          onClick={() => setLightboxUrl(null)}
          style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.92)", zIndex: 9999, display: "flex", alignItems: "center", justifyContent: "center", cursor: "pointer" }}
        >
          <button
            type="button"
            aria-label="Close zoomed image"
            onClick={() => setLightboxUrl(null)}
            style={{ position: "absolute", top: 20, right: 20, background: "none", border: "none", color: "#fff", cursor: "pointer", padding: 8, display: "flex", alignItems: "center", justifyContent: "center" }}
          >
            <X size={30} />
          </button>
          <div style={{ position: "relative", width: "80vw", height: "85vh" }}>
            <Image unoptimized={true} src={lightboxUrl} alt="Zoomed" fill sizes="80vw" style={{ objectFit: "contain" }} />
          </div>
        </div>
      )}

      {/* ── Size Chart Popup Modal ── */}
      <SizeChartModal
        isOpen={showSizeChartModal}
        onClose={() => setShowSizeChartModal(false)}
        product={product}
      />

      {/* ── [TEMPORARY DISCONNECT] AI Virtual Fit Check Modal disconnected temporarily ── */}
      {/* <VirtualTryOnModal
        isOpen={showVirtualFitModal}
        onClose={() => setShowVirtualFitModal(false)}
        product={{
          id: product.id,
          name: product.name,
          image_url: images[0]?.url || product.image || (product.images?.[0]?.url ?? ""),
          price: product.selling_price || product.price || 0
        }}
        onAddToCart={() => {
          // Trigger standard Add To Cart flow
          const buyBtn = document.getElementById("add-to-cart-btn");
          if (buyBtn) buyBtn.click();
        }}
      /> */}

      <style dangerouslySetInnerHTML={{
        __html: `
        .product-page-wrapper {
          padding-bottom: 100px;
        }
        .product-gallery-container {
          position: relative;
          width: 100%;
        }
        .product-gallery-slider {
          display: flex;
          flex-direction: column;
          gap: 4px;
        }
        .product-gallery-slide {
          position: relative;
          width: 100%;
          aspect-ratio: 1/1;
          background: #f0f0f0;
          cursor: zoom-in;
        }
        .gallery-dots-indicator {
          display: none;
        }
        .product-videos-wrapper {
          width: 100%;
          padding: 14px 12px 16px;
          background: #fff;
          border-top: 1px solid #eee;
        }
        .product-videos-grid {
          display: grid;
          grid-template-columns: repeat(3, minmax(0, 1fr));
          gap: 10px;
        }
        .related-products-wrapper {
          max-width: 1400px;
          margin: 64px auto 0;
          padding: 0 40px 80px;
        }
        .product-selectors-container {
          display: grid;
          grid-template-columns: repeat(2, 1fr);
          gap: 24px 32px;
          margin-bottom: 24px;
        }
        .product-action-buttons-wrapper {
          display: flex;
          gap: 12px;
          margin-bottom: 16px;
        }
        @media (min-width: 769px) {
          .product-action-buttons-wrapper.is-bundle-active,
          .bundle-savings-outer-banner {
            display: none !important;
          }
        }
        .product-title {
          font-size: 26px;
          font-weight: 700;
          line-height: 1.2;
          letter-spacing: -0.3px;
        }
        .product-price-display {
          font-size: 18px;
          font-weight: 600;
        }

        @media (max-width: 768px) {
          .product-page-wrapper {
            padding-bottom: 140px !important;
          }
          .product-title {
            font-size: 20px !important;
            letter-spacing: -0.5px !important;
            line-height: 1.15 !important;
            font-weight: 800 !important;
          }
          .product-price-display {
            font-size: 15px !important;
          }
          .product-two-col {
            grid-template-columns: 1fr !important;
          }
          .product-sticky-right {
            position: static !important;
            max-height: none !important;
            padding: 16px 16px !important;
            overflow-y: visible !important;
          }
          .product-gallery-slider {
            flex-direction: row !important;
            overflow-x: auto;
            scroll-snap-type: x mandatory;
            scroll-behavior: smooth;
            gap: 0;
            -webkit-overflow-scrolling: touch;
          }
          .product-gallery-slider::-webkit-scrollbar {
            display: none;
          }
          .product-gallery-slide {
            min-width: 100%;
            scroll-snap-align: start;
          }
          .gallery-dots-indicator {
            display: flex;
            justify-content: center;
            gap: 8px;
            margin-top: 12px;
            margin-bottom: 8px;
          }
          .gallery-dots-indicator .dot {
            width: 6px;
            height: 6px;
            border-radius: 50%;
            background: #e5e5e5;
            cursor: pointer;
            transition: all 0.2s ease;
          }
          .gallery-dots-indicator .dot.active {
            background: #111;
            transform: scale(1.2);
          }
          .product-videos-wrapper {
            padding: 12px 12px 4px !important;
          }
          .product-videos-grid {
            grid-template-columns: repeat(3, minmax(0, 1fr)) !important;
            gap: 8px !important;
          }
          .related-products-wrapper {
            margin-top: 24px !important;
            padding: 0 16px 40px !important;
          }
          .related-products-grid {
            grid-template-columns: repeat(3, minmax(0, 1fr)) !important;
            gap: 10px !important;
          }
          .product-selectors-container {
            flex-direction: column !important;
            align-items: stretch !important;
            gap: 12px !important;
            margin-bottom: 12px !important;
          }
          .product-selectors-container > div {
            display: flex !important;
            flex-direction: row !important;
            align-items: center !important;
            justify-content: flex-start !important;
            gap: 16px !important;
            width: 100% !important;
            margin-bottom: 0 !important;
          }
          .product-selectors-container > div > p {
            margin-bottom: 0 !important;
            min-width: 60px !important;
            text-align: left !important;
          }
          .selectors-flex {
            justify-content: flex-start !important;
            flex: 1 !important;
          }
          .product-qty-and-size-row {
            display: flex !important;
            flex-direction: row !important;
            align-items: center !important;
            justify-content: space-between !important;
            width: 100% !important;
            margin-top: 14px !important;
            margin-bottom: 16px !important;
          }
          .product-qty-container {
            display: flex !important;
            flex-direction: row !important;
            align-items: center !important;
            justify-content: flex-start !important;
            margin-bottom: 0px !important;
            gap: 12px !important;
          }
          .product-qty-container > span {
            min-width: auto !important;
            width: auto !important;
            text-align: left !important;
          }
          .product-size-chart-row {
            display: flex !important;
            align-items: center !important;
            justify-content: flex-end !important;
            margin: 0 !important;
          }
          .product-divider {
            padding-top: 12px !important;
            margin-bottom: 12px !important;
          }
          .accordion-toggle-btn {
            padding: 10px 0 !important;
          }
          .accordion-content-box {
            padding-bottom: 12px !important;
          }
          .product-action-buttons-wrapper {
            position: fixed !important;
            bottom: 52px !important;
            left: 0 !important;
            right: 0 !important;
            background: #fff !important;
            border-top: 1px solid #eee !important;
            padding: 8px 16px !important;
            margin-bottom: 0 !important;
            z-index: 90 !important;
            box-shadow: 0 -4px 16px rgba(0, 0, 0, 0.08) !important;
          }
          .product-action-buttons-wrapper button {
            height: 40px !important;
            font-size: 11px !important;
            letter-spacing: 0.5px !important;
          }
        }

        @media (max-width: 480px) {
          .related-products-grid {
            grid-template-columns: repeat(2, minmax(0, 1fr)) !important;
          }
        }
      ` }} />
    </div>
  );
}
