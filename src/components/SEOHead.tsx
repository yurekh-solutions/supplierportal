import React, { useEffect } from "react";

interface SEOHeadProps {
  title?: string;
  description?: string;
  keywords?: string;
  canonicalUrl?: string;
  ogImage?: string;
  ogType?: "website" | "article";
  noindex?: boolean;
  structuredData?: object;
}

const SITE_URL = "https://ritzyardseller.com";
const DEFAULT_OG_IMAGE = `${SITE_URL}/og-image.png`;

/** Find a meta tag or create it in <head>. */
const ensureMeta = (attr: "name" | "property", key: string): HTMLMetaElement => {
  let el = document.head.querySelector<HTMLMetaElement>(`meta[${attr}="${key}"]`);
  if (!el) {
    el = document.createElement("meta");
    el.setAttribute(attr, key);
    document.head.appendChild(el);
  }
  return el;
};

const SEOHead: React.FC<SEOHeadProps> = ({
  title = "ritzyard Supplier Portal - Join India's Leading AI Procurement Platform",
  description = "Connect with verified buyers across India. AI-powered supplier platform with quick onboarding, real-time analytics, and secure payments.",
  keywords = "ritzyard supplier portal, supplier registration India, construction material suppliers, B2B procurement platform, verified buyers, supplier onboarding",
  canonicalUrl,
  ogImage = DEFAULT_OG_IMAGE,
  ogType = "website",
  noindex = false,
  structuredData,
}) => {
  const structuredDataJson = structuredData ? JSON.stringify(structuredData) : "";

  useEffect(() => {
    // Title
    document.title = title;

    // Core meta tags
    ensureMeta("name", "title").setAttribute("content", title);
    ensureMeta("name", "description").setAttribute("content", description);
    ensureMeta("name", "keywords").setAttribute("content", keywords);
    ensureMeta("name", "robots").setAttribute(
      "content",
      noindex
        ? "noindex, nofollow"
        : "index, follow, max-image-preview:large, max-snippet:-1, max-video-preview:-1"
    );

    // Canonical URL
    if (canonicalUrl) {
      let canonical = document.head.querySelector<HTMLLinkElement>('link[rel="canonical"]');
      if (!canonical) {
        canonical = document.createElement("link");
        canonical.setAttribute("rel", "canonical");
        document.head.appendChild(canonical);
      }
      canonical.setAttribute("href", canonicalUrl);
    }

    // Open Graph
    ensureMeta("property", "og:title").setAttribute("content", title);
    ensureMeta("property", "og:description").setAttribute("content", description);
    ensureMeta("property", "og:type").setAttribute("content", ogType);
    if (ogImage) ensureMeta("property", "og:image").setAttribute("content", ogImage);
    if (canonicalUrl) ensureMeta("property", "og:url").setAttribute("content", canonicalUrl);

    // Twitter
    ensureMeta("name", "twitter:card").setAttribute("content", "summary_large_image");
    ensureMeta("name", "twitter:title").setAttribute("content", title);
    ensureMeta("name", "twitter:description").setAttribute("content", description);
    if (ogImage) ensureMeta("name", "twitter:image").setAttribute("content", ogImage);
    if (canonicalUrl) ensureMeta("name", "twitter:url").setAttribute("content", canonicalUrl);

    // Page-level structured data
    const existing = document.head.querySelector('script[type="application/ld+json"][data-seo="page"]');
    if (structuredDataJson) {
      const script = existing || document.createElement("script");
      if (!existing) {
        script.setAttribute("type", "application/ld+json");
        script.setAttribute("data-seo", "page");
        document.head.appendChild(script);
      }
      script.textContent = structuredDataJson;
    } else if (existing) {
      // Drop stale schema when navigating to a page without one
      existing.remove();
    }
  }, [title, description, keywords, canonicalUrl, ogImage, ogType, noindex, structuredDataJson]);

  // Cleanup page schema on unmount
  useEffect(() => {
    return () => {
      document.head.querySelector('script[type="application/ld+json"][data-seo="page"]')?.remove();
    };
  }, []);

  return null;
};

export default SEOHead;
